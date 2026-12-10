# Orquestra o fluxo completo: SCRAPING -> RESUMO (IA) -> POSTGRES (+ PLANILHA opcional).
#
# Cada execução fica registrada em pipeline_execucoes, que também funciona como
# trava: só uma execução (busca ou reprocessamento) roda por vez. Ao terminar,
# quem pediu a busca recebe uma notificação com o resultado.
#
# Rodar à mão:  cd backend && python pipeline.py [FAPESC FINEP CNPq ...]

import sys

import config
from banco import repositorio
from banco.conexao import conectar
from banco.migrar import aplicar_migracoes
from resumo.resumoGemini import analisar_edital_pdf
from scraping.scraping import ColetaFalhou, scrapingCNPQ, scrapingFAPESC, scrapingFINEP

# Fontes ligadas ao pipeline. Para incluir outra agência, o scraper precisa
# devolver o mesmo relatório que scrapingFAPESC.
FONTES = {
    "FAPESC": scrapingFAPESC,
    "FINEP": scrapingFINEP,
    "CNPq": scrapingCNPQ,
}
FONTE_PADRAO = "FAPESC"


def _plural(n, singular, plural):
    return f"{n} {singular if n == 1 else plural}"


def _link_edital(edital):
    return f"/editais-triagem/{edital['id']}" if edital.get("em_triagem") else f"/editais/{edital['id']}"


# ---------------------------------------------------------------------------
# Etapas
# ---------------------------------------------------------------------------

def _coletar(fontes, detalhes):
    """Roda os scrapers. Devolve os editais lidos e anota alertas de coleta."""
    lidos = []
    for fonte in fontes:
        print(f"\n=== SCRAPING {fonte} ===")
        try:
            relatorio = FONTES[fonte]()
        except ColetaFalhou as e:
            detalhes["alertas"].append(f"{fonte}: {e}")
            detalhes["fontes_com_erro"].append(fonte)
            continue
        except Exception as e:  # erro inesperado no scraper não derruba as outras fontes
            detalhes["alertas"].append(f"{fonte}: erro inesperado na coleta: {e}")
            detalhes["fontes_com_erro"].append(fonte)
            continue

        detalhes["coleta"][fonte] = {
            "paginas": relatorio["paginas"],
            "lidos": len(relatorio["editais"]),
            "vencidos": relatorio["vencidos"],
            "falhas": relatorio["falhas"],
            "avisos": relatorio["avisos"],
        }
        # sinais de que o site mudou e o scraper precisa de ajuste
        if relatorio["paginas"] == 0:
            detalhes["alertas"].append(
                f"{fonte}: nenhum edital encontrado na página de chamadas. O layout do site pode ter mudado."
            )
        elif relatorio["falhas"] and len(relatorio["falhas"]) == relatorio["paginas"]:
            detalhes["alertas"].append(
                f"{fonte}: nenhuma das {relatorio['paginas']} páginas de edital pôde ser lida "
                f"({relatorio['falhas'][0]['erro']}). O layout do site pode ter mudado."
            )
        elif relatorio["falhas"]:
            detalhes["alertas"].append(
                f"{fonte}: {_plural(len(relatorio['falhas']), 'página não pôde ser lida', 'páginas não puderam ser lidas')}."
            )
        if relatorio["avisos"]:
            detalhes["alertas"].append(
                f"{fonte}: {_plural(len(relatorio['avisos']), 'dado foi lido', 'dados foram lidos')} "
                "por seletor alternativo. Confira se o layout do site mudou."
            )
        lidos += relatorio["editais"]
    return lidos


def _registrar_erratas(conn, edital, erratas, detalhes, notificar_novas, destinatarios):
    for errata in erratas:
        if repositorio.registrar_errata(conn, edital["id"], errata["titulo"], errata["link"]):
            detalhes["erratas"].append({"edital_id": edital["id"], "titulo": errata["titulo"], "link": errata["link"]})
            # gerentes e as equipes dos projetos do edital (as regras podem ter mudado)
            avisar = (
                list(dict.fromkeys(destinatarios + repositorio.ids_equipes_do_edital(conn, edital["id"])))
                if notificar_novas else []
            )
            if avisar:
                repositorio.notificar(
                    conn, avisar,
                    f"Nova retificação publicada para o edital **{edital['titulo']}**: {errata['titulo']}.",
                    link=_link_edital(edital), tipo="errata", edital_id=edital["id"],
                )


def _separar_novos(conn, lidos, detalhes, gerentes):
    """Separa o que é edital novo do que já existe. Para os existentes, registra
    as erratas: retificações da página e PDF novo com o mesmo título."""
    novos, vistos = [], set()
    for dados in lidos:
        # o mesmo edital duas vezes na coleta (ex.: listado em duas páginas)
        if dados["edital_link"] in vistos:
            continue
        vistos.add(dados["edital_link"])
        chave = (dados["edital_link"], dados["pagina_link"], dados["titulo"], dados["organizacao"])
        existente = repositorio.encontrar_edital_existente(conn, *chave)
        if existente is None:
            if repositorio.edital_foi_excluido(conn, *chave):
                print(f"  Excluído por um gerente, ignorado: {dados['titulo'][:60]}")
            else:
                novos.append(dados)
            continue
        erratas = list(dados.get("erratas") or [])
        if dados["edital_link"] != existente["edital_link"]:
            erratas.insert(0, {"titulo": f"Novo PDF do edital: {dados['titulo']}", "link": dados["edital_link"]})
        _registrar_erratas(conn, existente, erratas, detalhes, True, gerentes)
    return novos


def avaliar_curadoria(edital_id, conn=None):
    """Guia de curadoria com IA (sugestões dos critérios) de um edital em
    triagem. Roda sozinho quando o edital chega; uma falha não interrompe nada:
    a página de revisão tenta de novo quando o gerente abrir o edital."""
    if not config.CURADORIA_IA_AUTOMATICA:
        return
    from resumo.curadoriaGemini import avaliar_edital

    propria = conn is None
    conn = conn or conectar()
    try:
        edital = repositorio.buscar_edital(conn, edital_id)
        if edital is None or not edital.get("em_triagem"):
            return
        avaliacao = avaliar_edital(edital)
        if "erro" in avaliacao:
            print(f"    AVISO: guia de curadoria não gerado: {avaliacao['erro']}")
            return
        repositorio.salvar_curadoria_ia(conn, edital_id, avaliacao)
        print(f"    Guia de curadoria: {avaliacao['atendidos']}/6 critérios ({avaliacao['recomendacao']})")
    except Exception as erro:
        conn.rollback()
        print(f"    AVISO: guia de curadoria não gerado: {erro}")
    finally:
        if propria:
            conn.close()


def _resumir_novos(conn, novos, detalhes, usuario_id):
    for i, dados in enumerate(novos, start=1):
        print(f"\n[{i}/{len(novos)}] {dados['titulo'][:60]}")
        resumo = analisar_edital_pdf(dados["edital_link"])
        novo_id = repositorio.inserir_edital(conn, dados, resumo)
        if not novo_id:
            print("    Já existia no banco (ignorado)")
            continue
        print(f"    Salvo no banco (id {novo_id})")
        edital = {"id": novo_id, "titulo": dados["titulo"], "em_triagem": True}
        detalhes["novos"].append({"id": novo_id, "titulo": dados["titulo"], "resumo_ok": "erro" not in resumo})
        if "erro" in resumo:
            detalhes["falhas_resumo"].append({"id": novo_id, "titulo": dados["titulo"], "erro": resumo["erro"]})
        else:
            avaliar_curadoria(novo_id, conn)
        # retificações que já estavam na página entram junto, sem notificação à parte
        _registrar_erratas(conn, edital, dados.get("erratas") or [], detalhes, False, [])
        try:
            repositorio.notificar_edital_em_triagem(conn, dados["titulo"], criador_id=usuario_id)
        except Exception as erro:
            conn.rollback()
            print(f"    AVISO: não foi possível notificar os gerentes: {erro}")


def _reprocessar(conn, editais, detalhes):
    for edital in editais:
        print(f"\n[nova tentativa] {edital['titulo'][:60]}")
        resumo = analisar_edital_pdf(edital["edital_link"])
        situacao = repositorio.aplicar_resumo(conn, edital["id"], resumo)
        if situacao is None:
            continue
        detalhes["reprocessados"].append({"id": edital["id"], "titulo": edital["titulo"], "resumo_ok": situacao == "ok"})
        if situacao == "falhou":
            detalhes["falhas_resumo"].append({"id": edital["id"], "titulo": edital["titulo"], "erro": resumo["erro"]})
        else:
            avaliar_curadoria(edital["id"], conn)


def _gravar_planilha(novos, detalhes, fontes):
    if not (config.GRAVAR_SHEETS and novos):
        return
    print("\n=== PLANILHA: gravando no Google Sheets ===")
    try:
        # imports aqui dentro: só carrega gspread se for realmente usar a planilha
        from planilha.conectarPlanilha import conectarPlanilha
        from planilha.editarPlanilha import editarPlanilha

        wks, _vencidos, _aprovados = conectarPlanilha()
        erratas = [{"titulo": e["titulo"], "link": e["link"], "linha": 0} for e in detalhes["erratas"]]
        editarPlanilha(1, wks, novos, erratas, ", ".join(fontes), len(novos))
        print(" Planilha atualizada!")
    except Exception as e:
        detalhes["alertas"].append(f"Planilha: não foi possível gravar no Google Sheets: {e}")


def _resultado(detalhes, tipo):
    """(status, mensagem) da execução."""
    novos = len(detalhes["novos"])
    falhas = len(detalhes["falhas_resumo"])
    if tipo == "reprocessamento":
        ok = any(r["resumo_ok"] for r in detalhes["reprocessados"])
        if ok:
            return "concluido", "Resumo gerado com sucesso."
        erro = detalhes["falhas_resumo"][0]["erro"] if detalhes["falhas_resumo"] else "o resumo não estava mais em falha"
        return "alerta", f"A nova tentativa de resumo falhou: {erro}"

    partes = [_plural(novos, "edital novo", "editais novos")]
    if detalhes["erratas"]:
        partes.append(_plural(len(detalhes["erratas"]), "retificação registrada", "retificações registradas"))
    reprocessados_ok = sum(r["resumo_ok"] for r in detalhes["reprocessados"])
    if reprocessados_ok:
        partes.append(_plural(reprocessados_ok, "resumo refeito", "resumos refeitos"))
    if falhas:
        partes.append(_plural(falhas, "resumo com falha", "resumos com falha"))
    mensagem = ", ".join(partes) + "."
    if detalhes["alertas"]:
        mensagem += " Atenção: " + " ".join(detalhes["alertas"])

    if detalhes["fontes_com_erro"] and len(detalhes["fontes_com_erro"]) == len(detalhes["fontes"]):
        return "falhou", "A busca não pôde ser feita. " + " ".join(detalhes["alertas"])
    return ("alerta" if detalhes["alertas"] or falhas else "concluido"), mensagem


def _detalhes_vazios(fontes):
    return {
        "fontes": list(fontes), "coleta": {}, "novos": [], "erratas": [], "reprocessados": [],
        "falhas_resumo": [], "alertas": [], "fontes_com_erro": [],
    }


def _finalizar(conn, execucao, status, mensagem, detalhes, usuario_id):
    repositorio.finalizar_execucao(conn, execucao["id"], status, mensagem, detalhes)
    print(f"\n[{status}] {mensagem}")
    # quem pediu recebe o resultado; sem ninguém (linha de comando), avisa os
    # gerentes só se algo precisar de atenção
    destinatarios = [usuario_id] if usuario_id else (repositorio.ids_gerentes(conn) if status != "concluido" else [])
    if not destinatarios:
        return
    titulo = (
        ("Busca automática de editais" if execucao.get("automatica") else "Busca de editais")
        if execucao["tipo"] == "busca" else "Nova tentativa de resumo"
    )
    rotulo = {"concluido": "concluída", "alerta": "concluída com alertas", "falhou": "falhou"}.get(status, status)
    link = "/editais-triagem"
    if execucao.get("edital_id"):
        edital = repositorio.buscar_edital(conn, execucao["edital_id"])
        if edital:
            link = f"/editais-triagem/{edital['id']}" if edital.get("em_triagem") else f"/editais/{edital['id']}/editar"
    try:
        repositorio.notificar(conn, destinatarios, f"**{titulo} {rotulo}.** {mensagem}", link=link, tipo="pipeline")
    except Exception as e:
        conn.rollback()
        print(f"AVISO: não foi possível notificar o resultado: {e}")


# ---------------------------------------------------------------------------
# Entradas
# ---------------------------------------------------------------------------

def validar_fontes(fontes):
    # sem diferenciar maiúsculas ("cnpq" ou "CNPQ" viram "CNPq"), devolvendo o nome de FONTES
    por_nome = {nome.upper(): nome for nome in FONTES}
    fontes = [f.strip() for f in (fontes or []) if f and f.strip()] or [FONTE_PADRAO]
    desconhecidas = [f for f in fontes if f.upper() not in por_nome]
    if desconhecidas:
        raise ValueError(
            f"Fonte(s) não disponível(is): {', '.join(desconhecidas)}. Disponíveis: {', '.join(FONTES)}."
        )
    return list(dict.fromkeys(por_nome[f.upper()] for f in fontes))


def _abrir_execucao(conn, tipo, fontes, usuario_id, edital_id, execucao_id):
    """Usa a execução já registrada pela API ou registra uma (linha de comando)."""
    if execucao_id is not None:
        return repositorio.buscar_execucao(conn, execucao_id)
    return repositorio.iniciar_execucao(conn, tipo, fontes, usuario_id, edital_id)


def executar_pipeline(fontes=None, execucao_id=None, usuario_id=None):
    """Busca editais novos nas fontes, resume com IA e grava em triagem.
    Também tenta de novo os resumos que falharam em execuções anteriores."""
    fontes = validar_fontes(fontes)
    conn = conectar()
    execucao = None
    detalhes = _detalhes_vazios(fontes)
    try:
        aplicar_migracoes(conn)
        execucao = _abrir_execucao(conn, "busca", fontes, usuario_id, None, execucao_id)
        gerentes = repositorio.ids_gerentes(conn)

        lidos = _coletar(fontes, detalhes)
        novos = _separar_novos(conn, lidos, detalhes, gerentes)
        pendentes = repositorio.listar_editais_para_reprocessar(conn)

        # LIMITE_EDITAIS limita as chamadas à IA (novos primeiro, depois as novas tentativas)
        if config.LIMITE_EDITAIS:
            novos = novos[:config.LIMITE_EDITAIS]
            pendentes = pendentes[:max(0, config.LIMITE_EDITAIS - len(novos))]

        print(f"\n=== RESUMO + BANCO ({len(novos)} novos, {len(pendentes)} para tentar de novo) ===")
        _resumir_novos(conn, novos, detalhes, usuario_id)
        _reprocessar(conn, pendentes, detalhes)
        _gravar_planilha(novos, detalhes, fontes)

        status, mensagem = _resultado(detalhes, "busca")
        _finalizar(conn, execucao, status, mensagem, detalhes, usuario_id)
        return len(detalhes["novos"])
    except Exception as e:
        conn.rollback()
        print(f"\nERRO no pipeline: {e}")
        if execucao is not None:
            detalhes["alertas"].append(str(e))
            _finalizar(conn, execucao, "falhou", f"A busca parou por um erro: {e}", detalhes, usuario_id)
        raise
    finally:
        conn.close()


def executar_reprocessamento(edital_id, execucao_id=None, usuario_id=None):
    """Nova tentativa de resumo de um edital cujo resumo falhou (pedida pelo gerente)."""
    conn = conectar()
    execucao = None
    detalhes = _detalhes_vazios([])
    try:
        execucao = _abrir_execucao(conn, "reprocessamento", [], usuario_id, edital_id, execucao_id)
        edital = repositorio.buscar_edital(conn, edital_id)
        if edital is None or edital.get("resumo_status") != "falhou":
            _finalizar(conn, execucao, "falhou", "O resumo deste edital não está mais em falha.", detalhes, usuario_id)
            return
        _reprocessar(conn, [edital], detalhes)
        status, mensagem = _resultado(detalhes, "reprocessamento")
        _finalizar(conn, execucao, status, mensagem, detalhes, usuario_id)
    except Exception as e:
        conn.rollback()
        print(f"\nERRO no reprocessamento: {e}")
        if execucao is not None:
            _finalizar(conn, execucao, "falhou", f"A nova tentativa parou por um erro: {e}", detalhes, usuario_id)
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    try:
        executar_pipeline(sys.argv[1:])
    except repositorio.ExecucaoEmAndamento as e:
        x = e.execucao or {}
        print(f"Já existe uma execução em andamento (id {x.get('id')}, iniciada em {x.get('iniciado_em')}).")
        sys.exit(1)
