# API web que lê os editais do banco e entrega em JSON para o front-end.
from fastapi import FastAPI, HTTPException, BackgroundTasks, Query, UploadFile, File, Form, Depends, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, ValidationError
from fastapi.exceptions import RequestValidationError
from typing import Annotated, List, Literal, Optional
from pathlib import Path
from decimal import Decimal
import os
import shutil
import uuid
from banco.conexao import conectar, abrir_pool, fechar_pool
from banco import repositorio
from banco.migrar import aplicar_migracoes
import pipeline
from auth import (
    gerar_hash, verificar_senha, gerar_token, hash_token, validar_senha, normalizar_email,
)
from datetime import date, timedelta
from contextlib import asynccontextmanager, suppress
import asyncio

PASTA_UPLOADS = Path(__file__).parent / "uploads" / "projetos"
PASTA_UPLOADS_PERFIL = Path(__file__).parent / "uploads" / "perfil"
PASTA_UPLOADS_HISTORICO = Path(__file__).parent / "uploads" / "historico"
PASTA_UPLOADS_EDITAIS = Path(__file__).parent / "uploads" / "editais"
PASTA_UPLOADS_RAIZ = Path(__file__).parent / "uploads"


def _apagar_do_disco(caminhos=(), pastas=()):
    """Apaga arquivos de registros excluídos. Só mexe dentro de api/uploads/;
    uma falha aqui não desfaz a exclusão (o registro já saiu do banco)."""
    raiz = PASTA_UPLOADS_RAIZ.resolve()
    for caminho in caminhos:
        try:
            alvo = Path(caminho).resolve()
            if alvo.is_relative_to(raiz):
                alvo.unlink(missing_ok=True)
        except OSError as erro:
            print(f"AVISO: não foi possível apagar {caminho}: {erro}")
    for pasta in pastas:
        alvo = Path(pasta).resolve()
        if alvo.is_relative_to(raiz) and alvo != raiz:
            shutil.rmtree(alvo, ignore_errors=True)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Aplica as migrações pendentes (banco/migracoes/) antes de abrir o pool. Se o
    # banco estiver fora do ar, a API sobe mesmo assim e cada requisição reporta o erro.
    try:
        conn = conectar()
        try:
            aplicar_migracoes(conn)
        finally:
            conn.close()
    except Exception as erro:
        print(f"AVISO: não foi possível aplicar as migrações do banco: {erro}")
    abrir_pool()
    # uma execução do pipeline que estava rodando quando o servidor parou não vai terminar
    try:
        conn = conectar()
        try:
            if repositorio.interromper_execucoes_orfas(conn, todas=True):
                print("Execuções do pipeline interrompidas pelo reinício foram marcadas.")
        finally:
            conn.close()
    except Exception as erro:
        print(f"AVISO: não foi possível conferir as execuções do pipeline: {erro}")

    tarefa_alertas = asyncio.create_task(_verificar_avaliacoes_atrasadas_periodicamente())
    yield
    tarefa_alertas.cancel()
    with suppress(asyncio.CancelledError):
        await tarefa_alertas
    fechar_pool()


INTERVALO_VERIFICACAO_AVALIACOES = 10 * 60  # segundos


def _alertar_avaliacoes_atrasadas():
    conn = conectar()
    try:
        alertados = repositorio.alertar_avaliacoes_atrasadas(conn)
        if alertados:
            print(f"Gerentes avisados sobre {alertados} projeto(s) com avaliação atrasada.")
    finally:
        conn.close()


async def _verificar_avaliacoes_atrasadas_periodicamente():
    """Procura projetos pendentes que passaram do prazo de avaliação e avisa os
    gerentes. Roda ao subir a API e depois a cada 10 minutos."""
    while True:
        try:
            await asyncio.to_thread(_alertar_avaliacoes_atrasadas)
        except Exception as erro:
            print(f"AVISO: falha ao verificar avaliações atrasadas: {erro}")
        await asyncio.sleep(INTERVALO_VERIFICACAO_AVALIACOES)


app = FastAPI(title="API WebNIT SATC", lifespan=lifespan)

# CORS: só os endereços do front-end podem chamar a API pelo navegador.
# Configure em CORS_ORIGINS (no .env), separando os endereços por vírgula. Sem
# ela, vale o front local (porta 5173) e, dentro de um GitHub Codespace, o
# endereço público da porta 5173 desse Codespace.
def _origens_padrao():
    origens = ["http://localhost:5173", "http://127.0.0.1:5173"]
    codespace = os.getenv("CODESPACE_NAME")
    dominio = os.getenv("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN")
    if codespace and dominio:
        origens.append(f"https://{codespace}-5173.{dominio}")
    return origens


ORIGENS_PERMITIDAS = [
    o.strip().rstrip("/") for o in os.getenv("CORS_ORIGINS", "").split(",") if o.strip()
] or _origens_padrao()
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGENS_PERMITIDAS,
    # A autenticação vai no cabeçalho Authorization, não em cookies.
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def cabecalhos_de_seguranca(request: Request, call_next):
    resposta = await call_next(request)
    # impede o navegador de "adivinhar" o tipo de um arquivo enviado (ex.: tratar como HTML)
    resposta.headers.setdefault("X-Content-Type-Options", "nosniff")
    return resposta


# ---------------------------------------------------------------------------
# Autenticação
#
# O login devolve um token de sessão. O front-end envia esse token em todas as
# requisições (cabeçalho "Authorization: Bearer <token>") e a API descobre quem
# é o usuário a partir dele, sem confiar em ids enviados pelo cliente.
# ---------------------------------------------------------------------------

DURACAO_SESSAO = timedelta(hours=int(os.getenv("SESSAO_HORAS", "12")))
_esquema_bearer = HTTPBearer(auto_error=False)


def _nao_autenticado(mensagem: str):
    return HTTPException(status_code=401, detail=mensagem, headers={"WWW-Authenticate": "Bearer"})


def sessao_atual(
    credenciais: Optional[HTTPAuthorizationCredentials] = Depends(_esquema_bearer),
) -> dict:
    if credenciais is None or not credenciais.credentials:
        raise _nao_autenticado("Faça login para continuar.")
    token_hash = hash_token(credenciais.credentials)
    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario_da_sessao(conn, token_hash)
    finally:
        conn.close()
    if usuario is None:
        raise _nao_autenticado("Sua sessão expirou. Faça login novamente.")
    usuario.pop("senha_hash", None)
    return {"usuario": usuario, "token_hash": token_hash}


def usuario_logado(sessao: dict = Depends(sessao_atual)) -> dict:
    return sessao["usuario"]


def gerente_logado(usuario: dict = Depends(usuario_logado)) -> dict:
    if usuario.get("cargo") != "GERENTE":
        raise HTTPException(status_code=403, detail="Acesso restrito a gerentes.")
    return usuario


UsuarioLogado = Annotated[dict, Depends(usuario_logado)]
GerenteLogado = Annotated[dict, Depends(gerente_logado)]


def _eh_gerente(usuario: dict) -> bool:
    return usuario.get("cargo") == "GERENTE"


def _dados_publicos_usuario(usuario: dict) -> dict:
    return {
        "id": usuario["id"],
        "email": usuario["email"],
        "nome": usuario["nome"],
        "tag": usuario["tag"],
        "cargo": usuario["cargo"],
    }


# ---------------------------------------------------------------------------
# Uploads
#
# O tipo do arquivo é decidido pela extensão (lista fechada) e, nas fotos, pelo
# conteúdo real. O nome gravado em disco é gerado pela API; o nome enviado pelo
# cliente só é usado para exibição e como nome sugerido no download.
# ---------------------------------------------------------------------------

TIPOS_PERMITIDOS = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
TAMANHO_MAXIMO = 5 * 1024 * 1024  # foto de perfil: 5 MB

EXTENSOES_ANEXO = {
    ".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt",
    ".xls", ".xlsx", ".ods", ".csv",
    ".ppt", ".pptx", ".odp",
    ".png", ".jpg", ".jpeg", ".webp",
    ".zip", ".rar", ".7z",
}
TAMANHO_MAXIMO_ANEXO = 25 * 1024 * 1024  # anexos de projeto, comentários e editais: 25 MB
MAX_ARQUIVOS_POR_ENVIO = 20
TAMANHO_MAXIMO_ARQUIVO_EDITAL = TAMANHO_MAXIMO_ANEXO


def _nome_seguro(nome: Optional[str]) -> str:
    """Só o nome do arquivo (sem pastas), sem caracteres de controle e com tamanho limitado."""
    nome = Path((nome or "").replace("\\", "/")).name
    nome = "".join(c for c in nome if c.isprintable()).strip()
    if len(nome) > 200:
        ext = Path(nome).suffix[:20]
        nome = nome[: 200 - len(ext)] + ext
    return nome


def _megabytes(n: int) -> str:
    return f"{n // (1024 * 1024)} MB"


async def _ler_upload(arquivo: UploadFile, extensoes, tamanho_maximo: int):
    """Confere extensão e tamanho e devolve (nome_original, extensao, conteudo)."""
    nome = _nome_seguro(arquivo.filename)
    extensao = Path(nome).suffix.lower()
    if not nome or extensao not in extensoes:
        permitidas = ", ".join(sorted(e.lstrip(".") for e in extensoes))
        raise HTTPException(
            status_code=415,
            detail=f"Tipo de arquivo não permitido: '{nome or 'sem nome'}'. Envie um destes: {permitidas}.",
        )
    conteudo = await arquivo.read(tamanho_maximo + 1)
    if len(conteudo) > tamanho_maximo:
        raise HTTPException(status_code=413, detail=f"'{nome}' passa do limite de {_megabytes(tamanho_maximo)}.")
    if not conteudo:
        raise HTTPException(status_code=400, detail=f"'{nome}' está vazio.")
    return nome, extensao, conteudo


def _extensao_real_da_imagem(conteudo: bytes) -> Optional[str]:
    """Identifica JPEG, PNG ou WebP pelos primeiros bytes (não confia no nome)."""
    if conteudo.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if conteudo.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if conteudo[:4] == b"RIFF" and conteudo[8:12] == b"WEBP":
        return ".webp"
    return None


def _caminho_novo(pasta: Path, extensao: str) -> Path:
    pasta.mkdir(parents=True, exist_ok=True)
    return pasta / f"{uuid.uuid4().hex}{extensao}"


def _enviar_arquivo(caminho: Optional[str], nome: Optional[str]):
    """Sempre como download (Content-Disposition: attachment), nunca exibido na página da API."""
    if not caminho or not Path(caminho).is_file():
        raise HTTPException(status_code=404, detail="Arquivo não encontrado no servidor")
    return FileResponse(caminho, filename=nome or Path(caminho).name, content_disposition_type="attachment")


@app.get("/teste")
def teste():
    return {"ok": True}


# ---------------------------------------------------------------------------
# Editais
# ---------------------------------------------------------------------------

@app.get("/editais")
def listar_editais(usuario: UsuarioLogado, tag: List[str] = Query(default=[])):
    """Lista os editais. Aceita múltiplos ?tag=... para filtrar por área."""
    conn = conectar()
    try:
        return repositorio.listar_editais(conn, tag or None)
    finally:
        conn.close()


def _buscar_edital_publico(conn, edital_id):
    """Edital visível a todos. Os que ainda estão em triagem 'não existem' aqui."""
    edital = repositorio.buscar_edital(conn, edital_id)
    if edital is None or edital.get("em_triagem"):
        raise HTTPException(status_code=404, detail="Edital não encontrado")
    return edital


@app.get("/editais/{edital_id}")
def detalhar_edital(edital_id: int, usuario: UsuarioLogado, visualizacao: bool = False):
    """Mostra um edital específico.

    Com `?visualizacao=true` (página do edital), conta uma visualização do usuário
    logado para os indicadores de engajamento do dashboard.
    """
    conn = conectar()
    try:
        edital = _buscar_edital_publico(conn, edital_id)
        edital["erratas"] = repositorio.listar_erratas(conn, edital_id)
        if visualizacao:
            try:
                repositorio.registrar_visualizacao_edital(conn, edital_id, usuario["id"])
            except Exception as exc:  # métrica não pode derrubar a página
                conn.rollback()
                print(f"[aviso] visualização não registrada: {exc}")
        return edital
    finally:
        conn.close()


@app.get("/editais/{edital_id}/impacto-exclusao")
def impacto_exclusao_edital(edital_id: int, gerente: GerenteLogado):
    """O que some junto com o edital: os projetos vinculados (com equipe e arquivos)."""
    conn = conectar()
    try:
        _buscar_edital_publico(conn, edital_id)
        projetos = repositorio.projetos_do_edital(conn, edital_id)
        return {"projetos": projetos, "total_projetos": len(projetos)}
    finally:
        conn.close()


@app.delete("/editais/{edital_id}")
def deletar_edital(
    edital_id: int,
    gerente: GerenteLogado,
    confirmar_projetos: int = Query(0, ge=0, description="Quantos projetos vinculados o gerente viu e aceita excluir"),
):
    """Exclui o edital. Se houver projetos vinculados (que são excluídos junto), o
    gerente precisa ter visto o impacto (GET .../impacto-exclusao) e confirmar a
    quantidade em ?confirmar_projetos=N; se ela mudou nesse meio tempo, recebe 409."""
    conn = conectar()
    try:
        _buscar_edital_publico(conn, edital_id)
        projetos = [p["id"] for p in repositorio.listar_projetos(conn, edital_id=edital_id)]
        if projetos and confirmar_projetos != len(projetos):
            n = len(projetos)
            raise HTTPException(
                status_code=409,
                detail=(f"Este edital tem {n} projeto{'s' if n > 1 else ''} vinculado{'s' if n > 1 else ''}, "
                        "que também ser" + ("ão" if n > 1 else "á") + " excluído" + ("s" if n > 1 else "")
                        + ". Confira o impacto e confirme a exclusão."),
            )
        removido_id, caminhos = repositorio.deletar_edital(conn, edital_id, ator_id=gerente["id"])
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Edital não encontrado")
        _apagar_do_disco(
            caminhos,
            pastas=[PASTA_UPLOADS_EDITAIS / str(edital_id)] + [PASTA_UPLOADS / str(p) for p in projetos],
        )
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Triagem de editais (somente GERENTE)
#
# Editais novos do pipeline (scraping + IA) entram em triagem e só aparecem aqui.
# O gerente pode corrigir os textos e anexar arquivos; depois aceita (vai para a
# lista normal de editais) ou descarta (vai para os arquivados).
#
# O cargo vem da sessão do usuário logado (ver gerente_logado).
# ---------------------------------------------------------------------------

def _buscar_edital_em_triagem(conn, edital_id: int):
    edital = repositorio.buscar_edital(conn, edital_id)
    if edital is None:
        raise HTTPException(status_code=404, detail="Edital não encontrado")
    if not edital.get("em_triagem"):
        raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
    return edital


def _buscar_edital_publicado(conn, edital_id: int):
    """Edital já aceito na triagem (visível na lista de editais)."""
    edital = repositorio.buscar_edital(conn, edital_id)
    if edital is None or edital.get("em_triagem"):
        raise HTTPException(status_code=404, detail="Edital não encontrado")
    if edital.get("isarquivado"):
        raise HTTPException(status_code=409, detail="Este edital foi descartado na triagem.")
    return edital


class EditalTriagemAtualizar(BaseModel):
    titulo: Optional[str] = None
    codigo: Optional[str] = None
    organizacao: Optional[str] = None
    prazo_inicial: Optional[str] = None
    prazo_final: Optional[str] = None
    resumo: Optional[str] = None
    objetivo_principal: Optional[str] = None
    area_atuacao: Optional[str] = None
    custos: Optional[str] = None
    bolsas: Optional[str] = None
    financiamento: Optional[str] = None
    elegibilidade: Optional[str] = None
    requisitos: Optional[str] = None
    desclassificacao: Optional[str] = None
    submissao: Optional[str] = None
    resumo_prazos: Optional[str] = None
    outras_informacoes_relevantes: Optional[str] = None
    edital_link: Optional[str] = None
    pagina_link: Optional[str] = None
    pesquisadores_necessarios: Optional[List[str]] = None
    tags: Optional[List[str]] = None


class EditalTriagemCriar(EditalTriagemAtualizar):
    titulo: str
    organizacao: str
    edital_link: str


CAMPOS_OBRIGATORIOS_TRIAGEM = {
    "titulo": "título",
    "organizacao": "organização",
    "edital_link": "link do PDF do edital",
}
MSG_LINK_DUPLICADO = "Já existe um edital com esse link do PDF."


def _conferir_obrigatorios(campos: dict):
    for campo, nome in CAMPOS_OBRIGATORIOS_TRIAGEM.items():
        if campo in campos and not (campos[campo] or "").strip():
            raise HTTPException(status_code=400, detail=f"O campo '{nome}' não pode ficar vazio.")


@app.get("/triagem/editais")
def listar_editais_triagem(
    gerente: GerenteLogado,
    situacao: Literal["pendentes", "arquivados"] = Query("pendentes"),
):
    """Editais aguardando decisão ou descartados (só gerentes)."""
    conn = conectar()
    try:
        return repositorio.listar_editais_triagem(conn, situacao)
    finally:
        conn.close()


@app.get("/triagem/editais/contagem")
def contar_editais_triagem(gerente: GerenteLogado):
    conn = conectar()
    try:
        return repositorio.contar_editais_triagem(conn)
    finally:
        conn.close()


def _notificar_sem_falhar(conn, funcao, *args, **kwargs):
    """Uma falha ao notificar não deve desfazer a ação principal (já gravada)."""
    try:
        funcao(conn, *args, **kwargs)
    except Exception as erro:
        conn.rollback()
        print(f"AVISO: não foi possível enviar notificações ({funcao.__name__}): {erro}")


@app.post("/triagem/editais")
def criar_edital_triagem(dados: EditalTriagemCriar, gerente: GerenteLogado):
    """Cadastro manual: o edital entra nos pendentes, como os que vêm do pipeline."""
    conn = conectar()
    try:
        campos = dados.model_dump(exclude_unset=True)
        _conferir_obrigatorios(campos)
        try:
            novo = repositorio.criar_edital_triagem(conn, campos)
        except repositorio.LinkDuplicado:
            raise HTTPException(status_code=409, detail=MSG_LINK_DUPLICADO)
        except repositorio.DataInvalida as erro:
            raise HTTPException(status_code=422, detail=str(erro))
        _notificar_sem_falhar(
            conn, repositorio.notificar_edital_em_triagem, novo["titulo"], criador_id=gerente["id"]
        )
        novo.pop("resumo_completo", None)
        novo["arquivos"] = []
        return novo
    finally:
        conn.close()


# Declarada antes de /triagem/editais/{edital_id} para "novo" não cair nela.
@app.get("/triagem/editais/novo")
def modelo_edital_triagem(gerente: GerenteLogado):
    """Edital vazio com as colunas deste banco: o formulário de cadastro só mostra
    os campos que existem, igual ao de revisão."""
    conn = conectar()
    try:
        modelo = {c: None for c in repositorio.colunas_editais(conn) if c != "resumo_completo"}
        modelo["arquivos"] = []
        return modelo
    finally:
        conn.close()


@app.get("/triagem/editais/{edital_id}")
def detalhar_edital_triagem(edital_id: int, gerente: GerenteLogado):
    conn = conectar()
    try:
        edital = _buscar_edital_em_triagem(conn, edital_id)
        edital.pop("resumo_completo", None)
        edital["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        edital["erratas"] = repositorio.listar_erratas(conn, edital_id)
        edital["reprocessamento"] = repositorio.ultima_execucao(conn, "reprocessamento", edital_id)
        return edital
    finally:
        conn.close()


@app.patch("/triagem/editais/{edital_id}")
def editar_edital_triagem(edital_id: int, dados: EditalTriagemAtualizar, gerente: GerenteLogado):
    """Corrige os textos do edital enquanto ele está em triagem."""
    conn = conectar()
    try:
        _buscar_edital_em_triagem(conn, edital_id)
        campos = dados.model_dump(exclude_unset=True)
        _conferir_obrigatorios(campos)
        try:
            atualizado = repositorio.atualizar_edital_triagem(conn, edital_id, campos)
        except repositorio.LinkDuplicado:
            raise HTTPException(status_code=409, detail=MSG_LINK_DUPLICADO)
        except repositorio.DataInvalida as erro:
            raise HTTPException(status_code=422, detail=str(erro))
        if atualizado is None:
            raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
        atualizado.pop("resumo_completo", None)
        atualizado["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        return atualizado
    finally:
        conn.close()


@app.post("/triagem/editais/{edital_id}/aceitar")
def aceitar_edital_triagem(edital_id: int, gerente: GerenteLogado):
    """Aceita o edital: ele passa a aparecer na lista normal para colaboradores e gerentes."""
    conn = conectar()
    try:
        _buscar_edital_em_triagem(conn, edital_id)
        if repositorio.decidir_triagem(conn, edital_id, aceitar=True) is None:
            raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
        _notificar_sem_falhar(
            conn, repositorio.notificar_edital_aceito_por_area, edital_id, aprovador_id=gerente["id"]
        )
        return {"id": edital_id, "situacao": "aceito"}
    finally:
        conn.close()


@app.post("/triagem/editais/{edital_id}/descartar")
def descartar_edital_triagem(
    edital_id: int, gerente: GerenteLogado, motivo: Optional[str] = Query(None, max_length=300)
):
    """Descarta o edital: ele vai para a seção de arquivados (com o motivo, se informado)."""
    conn = conectar()
    try:
        _buscar_edital_em_triagem(conn, edital_id)
        motivo = (motivo or "").strip() or None
        if repositorio.decidir_triagem(conn, edital_id, aceitar=False, motivo=motivo) is None:
            raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
        return {"id": edital_id, "situacao": "descartado"}
    finally:
        conn.close()


@app.post("/triagem/editais/{edital_id}/desarquivar")
def desarquivar_edital_triagem(edital_id: int, gerente: GerenteLogado):
    """Devolve um edital descartado para os pendentes da triagem."""
    conn = conectar()
    try:
        if repositorio.desarquivar_edital_triagem(conn, edital_id) is None:
            raise HTTPException(status_code=409, detail="Este edital não está arquivado.")
        return {"id": edital_id, "situacao": "pendente"}
    finally:
        conn.close()


async def _salvar_arquivos_edital(conn, edital_id: int, arquivos: List[UploadFile]):
    # confere todos antes de gravar qualquer um
    lidos = [await _ler_upload(a, EXTENSOES_ANEXO, TAMANHO_MAXIMO_ARQUIVO_EDITAL) for a in arquivos]

    salvos = []
    for nome_original, extensao, conteudo in lidos:
        caminho = _caminho_novo(PASTA_UPLOADS_EDITAIS / str(edital_id), extensao)
        caminho.write_bytes(conteudo)
        novo_id = repositorio.adicionar_arquivo_edital(
            conn, edital_id, nome_original, str(caminho), len(conteudo))
        salvos.append({"id": novo_id, "nome_arquivo": nome_original, "tamanho_bytes": len(conteudo)})
    return salvos


def _remover_arquivo_edital(conn, edital_id: int, arquivo_id: int):
    caminho = repositorio.remover_arquivo_edital(conn, edital_id, arquivo_id)
    if caminho is None:
        raise HTTPException(status_code=404, detail="Arquivo não encontrado")
    Path(caminho).unlink(missing_ok=True)
    return {"id": arquivo_id, "removido": True}


@app.post("/triagem/editais/{edital_id}/arquivos")
async def enviar_arquivos_edital(
    edital_id: int,
    gerente: GerenteLogado,
    arquivos: List[UploadFile] = File(...),
):
    """Anexa um ou mais arquivos (multipart, campo 'arquivos') a um edital em triagem."""
    conn = conectar()
    try:
        _buscar_edital_em_triagem(conn, edital_id)
        return await _salvar_arquivos_edital(conn, edital_id, arquivos)
    finally:
        conn.close()


@app.delete("/triagem/editais/{edital_id}/arquivos/{arquivo_id}")
def remover_arquivo_edital(edital_id: int, arquivo_id: int, gerente: GerenteLogado):
    conn = conectar()
    try:
        _buscar_edital_em_triagem(conn, edital_id)
        return _remover_arquivo_edital(conn, edital_id, arquivo_id)
    finally:
        conn.close()


# --- Edição de editais já publicados (somente GERENTE) ----------------------
# Mesmos campos da triagem; as mudanças aparecem na hora para todos.

@app.get("/editais/{edital_id}/edicao")
def detalhar_edital_para_edicao(edital_id: int, gerente: GerenteLogado):
    conn = conectar()
    try:
        edital = _buscar_edital_publicado(conn, edital_id)
        edital.pop("resumo_completo", None)
        edital["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        edital["erratas"] = repositorio.listar_erratas(conn, edital_id)
        edital["reprocessamento"] = repositorio.ultima_execucao(conn, "reprocessamento", edital_id)
        return edital
    finally:
        conn.close()


@app.patch("/editais/{edital_id}")
def editar_edital_publicado(edital_id: int, dados: EditalTriagemAtualizar, gerente: GerenteLogado):
    """Corrige os dados de um edital que já passou pela triagem."""
    conn = conectar()
    try:
        _buscar_edital_publicado(conn, edital_id)
        campos = dados.model_dump(exclude_unset=True)
        _conferir_obrigatorios(campos)
        try:
            atualizado = repositorio.atualizar_edital_triagem(conn, edital_id, campos, publicado=True)
        except repositorio.LinkDuplicado:
            raise HTTPException(status_code=409, detail=MSG_LINK_DUPLICADO)
        except repositorio.DataInvalida as erro:
            raise HTTPException(status_code=422, detail=str(erro))
        if atualizado is None:
            raise HTTPException(status_code=409, detail="Este edital não pode mais ser editado.")
        atualizado = repositorio.buscar_edital(conn, edital_id)  # com os prazos calculados
        atualizado.pop("resumo_completo", None)
        atualizado["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        return atualizado
    finally:
        conn.close()


@app.post("/editais/{edital_id}/arquivos")
async def enviar_arquivos_edital_publicado(
    edital_id: int,
    gerente: GerenteLogado,
    arquivos: List[UploadFile] = File(...),
):
    conn = conectar()
    try:
        _buscar_edital_publicado(conn, edital_id)
        return await _salvar_arquivos_edital(conn, edital_id, arquivos)
    finally:
        conn.close()


@app.delete("/editais/{edital_id}/arquivos/{arquivo_id}")
def remover_arquivo_edital_publicado(edital_id: int, arquivo_id: int, gerente: GerenteLogado):
    conn = conectar()
    try:
        _buscar_edital_publicado(conn, edital_id)
        return _remover_arquivo_edital(conn, edital_id, arquivo_id)
    finally:
        conn.close()


# --- Arquivos extras de um edital (leitura) ---------------------------------
# Editais aceitos: qualquer usuário logado. Editais ainda em triagem: só gerentes.

def _exigir_acesso_aos_arquivos(conn, edital_id: int, usuario: dict):
    edital = repositorio.buscar_edital(conn, edital_id)
    if edital is None:
        raise HTTPException(status_code=404, detail="Edital não encontrado")
    if edital.get("em_triagem") and not _eh_gerente(usuario):
        raise HTTPException(status_code=404, detail="Edital não encontrado")


@app.get("/editais/{edital_id}/arquivos")
def listar_arquivos_edital(edital_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_acesso_aos_arquivos(conn, edital_id, usuario)
        return repositorio.listar_arquivos_edital(conn, edital_id)
    finally:
        conn.close()


@app.get("/editais/{edital_id}/arquivos/{arquivo_id}/download")
def baixar_arquivo_edital(edital_id: int, arquivo_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_acesso_aos_arquivos(conn, edital_id, usuario)
        arquivo = repositorio.buscar_arquivo_edital(conn, arquivo_id)
        if arquivo is None or arquivo["edital_id"] != edital_id:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado")
        return _enviar_arquivo(arquivo["caminho_arquivo"], arquivo["nome_arquivo"])
    finally:
        conn.close()


# --- Pipeline (somente GERENTE) ---------------------------------------------
# Uma execução por vez (busca ou nova tentativa de resumo). O front acompanha
# pelo GET /pipeline/status e quem pediu recebe uma notificação ao terminar.

def _em_andamento(erro: "repositorio.ExecucaoEmAndamento"):
    x = erro.execucao or {}
    quem = f" por {x['iniciado_por_nome']}" if x.get("iniciado_por_nome") else ""
    quando = f" às {x['iniciado_em'].astimezone(repositorio.FUSO_HORARIO):%H:%M}" if x.get("iniciado_em") else ""
    o_que = "Uma nova tentativa de resumo" if x.get("tipo") == "reprocessamento" else "Uma busca de editais"
    return HTTPException(
        status_code=409,
        detail=f"{o_que} já está em andamento (iniciada{quem}{quando}). Aguarde ela terminar.",
    )


@app.get("/pipeline/status")
def status_pipeline(gerente: GerenteLogado):
    """Fontes disponíveis, a execução em andamento (se houver) e a última busca."""
    conn = conectar()
    try:
        return {
            "fontes": list(pipeline.FONTES),
            "em_andamento": repositorio.execucao_em_andamento(conn),
            "ultima_busca": repositorio.ultima_execucao(conn, "busca"),
        }
    finally:
        conn.close()


@app.get("/pipeline/execucoes/{execucao_id}")
def detalhar_execucao(execucao_id: int, gerente: GerenteLogado):
    conn = conectar()
    try:
        execucao = repositorio.buscar_execucao(conn, execucao_id)
        if execucao is None:
            raise HTTPException(status_code=404, detail="Execução não encontrada")
        return execucao
    finally:
        conn.close()


@app.post("/pipeline/executar", status_code=202)
def rodar_pipeline(
    tarefas: BackgroundTasks,
    gerente: GerenteLogado,
    fonte: List[str] = Query(default=[]),
):
    """Dispara scraping + resumo + banco em segundo plano (só gerentes).
    Aceita um ou mais ?fonte=... entre as de GET /pipeline/status (sem fonte: FAPESC)."""
    try:
        fontes = pipeline.validar_fontes(fonte)
    except ValueError as erro:
        raise HTTPException(status_code=422, detail=str(erro))
    conn = conectar()
    try:
        execucao = repositorio.iniciar_execucao(conn, "busca", fontes, gerente["id"])
    except repositorio.ExecucaoEmAndamento as erro:
        raise _em_andamento(erro)
    finally:
        conn.close()
    tarefas.add_task(pipeline.executar_pipeline, fontes, execucao["id"], gerente["id"])
    return {
        "mensagem": "Busca iniciada. Você será notificado quando ela terminar; "
                    "os editais novos ficam em triagem até um gerente aceitá-los.",
        "execucao": execucao,
    }


@app.post("/editais/{edital_id}/resumo/reprocessar", status_code=202)
def reprocessar_resumo(edital_id: int, tarefas: BackgroundTasks, gerente: GerenteLogado):
    """Nova tentativa de resumo por IA de um edital cujo resumo falhou (em triagem
    ou já publicado). Só preenche os campos que estiverem vazios."""
    conn = conectar()
    try:
        edital = repositorio.buscar_edital(conn, edital_id)
        if edital is None:
            raise HTTPException(status_code=404, detail="Edital não encontrado")
        if edital.get("resumo_status") != "falhou":
            raise HTTPException(status_code=409, detail="O resumo deste edital não falhou.")
        try:
            execucao = repositorio.iniciar_execucao(conn, "reprocessamento", [], gerente["id"], edital_id)
        except repositorio.ExecucaoEmAndamento as erro:
            raise _em_andamento(erro)
    finally:
        conn.close()
    tarefas.add_task(pipeline.executar_reprocessamento, edital_id, execucao["id"], gerente["id"])
    return {"mensagem": "Nova tentativa de resumo iniciada.", "execucao": execucao}


# ---------------------------------------------------------------------------
# Cadastro, login e sessão
# ---------------------------------------------------------------------------

class LoginUsuario(BaseModel):
    email: str = Field(max_length=255)
    senha: str = Field(max_length=128)


class CadastroUsuario(BaseModel):
    nome: str = Field(max_length=255)
    email: str = Field(max_length=255)
    senha: str = Field(max_length=128)
    tag: List[str] = []


def _validar(funcao, valor):
    """Aplica uma regra de auth.py e devolve a mensagem dela como erro 422."""
    try:
        return funcao(valor)
    except ValueError as erro:
        raise HTTPException(status_code=422, detail=str(erro))


def _abrir_sessao(conn, usuario_id: int) -> str:
    token = gerar_token()
    repositorio.criar_sessao(conn, usuario_id, hash_token(token), DURACAO_SESSAO)
    return token


@app.post("/registrar")
def registrar_usuario(cadastro: CadastroUsuario):
    """Cria a conta (sempre como COLABORADOR) e já devolve um token de sessão,
    usado pelo front-end para enviar a foto de perfil logo em seguida."""
    nome = cadastro.nome.strip()
    if not nome:
        raise HTTPException(status_code=422, detail="Informe o seu nome.")
    email = _validar(normalizar_email, cadastro.email)
    _validar(validar_senha, cadastro.senha)

    conn = conectar()
    try:
        if repositorio.buscar_usuario(conn, email):
            raise HTTPException(status_code=400, detail="Email já registrado.")
        senha_hash = gerar_hash(cadastro.senha)
        try:
            novo_id = repositorio.criar_usuario(
                conn, email, senha_hash, cadastro.tag,
                cargo="COLABORADOR", nome=nome,
            )
        except ValueError as erro:
            raise HTTPException(status_code=422, detail=str(erro))
        return {
            "id": novo_id, "email": email, "nome": nome,
            "tag": cadastro.tag, "cargo": "COLABORADOR",
            "token": _abrir_sessao(conn, novo_id),
        }
    finally:
        conn.close()


@app.post("/login")
def login_usuario(credenciais: LoginUsuario):
    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario(conn, credenciais.email.strip())
        if not usuario or not verificar_senha(credenciais.senha, usuario["senha_hash"]):
            raise HTTPException(status_code=401, detail="Credenciais inválidas.")
        repositorio.registrar_acesso(conn, usuario["id"])
        return {**_dados_publicos_usuario(usuario), "token": _abrir_sessao(conn, usuario["id"])}
    finally:
        conn.close()


@app.get("/sessao")
def obter_sessao(usuario: UsuarioLogado):
    """Dados atuais do usuário logado (o front usa para manter o cargo em dia)."""
    return _dados_publicos_usuario(usuario)


@app.post("/logout")
def logout_usuario(sessao: dict = Depends(sessao_atual)):
    conn = conectar()
    try:
        repositorio.encerrar_sessao(conn, sessao["token_hash"])
        return {"ok": True}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Usuários
# ---------------------------------------------------------------------------

def _exigir_proprio_usuario(usuario: dict, usuario_id: int, mensagem: str):
    if usuario["id"] != usuario_id:
        raise HTTPException(status_code=403, detail=mensagem)


@app.get("/usuarios/buscar")
def buscar_usuarios(usuario: UsuarioLogado, q: str = Query(..., min_length=2, max_length=100)):
    """Busca colegas pelo nome (para montar a equipe). Devolve só id e nome."""
    conn = conectar()
    try:
        return repositorio.buscar_usuarios_por_nome(conn, q)
    finally:
        conn.close()


@app.post("/usuarios/{usuario_id}/foto")
async def enviar_foto_perfil(usuario_id: int, usuario: UsuarioLogado, foto: UploadFile = File(...)):
    _exigir_proprio_usuario(usuario, usuario_id, "Você só pode alterar a sua própria foto.")
    _, _, conteudo = await _ler_upload(foto, TIPOS_PERMITIDOS, TAMANHO_MAXIMO)
    extensao = _extensao_real_da_imagem(conteudo)
    if extensao is None:
        raise HTTPException(status_code=415, detail="A foto precisa ser uma imagem JPEG, PNG ou WebP.")

    conn = conectar()
    try:
        caminho = _caminho_novo(PASTA_UPLOADS_PERFIL, extensao)
        caminho.write_bytes(conteudo)
        anterior = usuario.get("foto_perfil")
        repositorio.atualizar_foto_perfil(conn, usuario_id, str(caminho))
        if anterior and Path(anterior).parent == PASTA_UPLOADS_PERFIL:
            Path(anterior).unlink(missing_ok=True)
        return {"usuario_id": usuario_id, "foto_perfil": caminho.name}
    finally:
        conn.close()


@app.get("/usuarios/{usuario_id}/foto")
def baixar_foto_perfil(usuario_id: int):
    """Pública de propósito: é carregada direto em <img>, que não envia o token.
    Só são servidas imagens com tipo conhecido (as aceitas no upload)."""
    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
    finally:
        conn.close()
    caminho = usuario.get("foto_perfil") if usuario else None
    tipo = TIPOS_PERMITIDOS.get(Path(caminho).suffix.lower()) if caminho else None
    if not caminho or tipo is None or not Path(caminho).is_file():
        raise HTTPException(status_code=404, detail="Foto não encontrada")
    return FileResponse(caminho, media_type=tipo)


class DadosUsuario(BaseModel):
    nome: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    senha_atual: Optional[str] = Field(None, max_length=128)
    nova_senha: Optional[str] = Field(None, max_length=128)


@app.put("/usuarios/{usuario_id}")
def atualizar_dados_usuario(usuario_id: int, dados: DadosUsuario, sessao: dict = Depends(sessao_atual)):
    """Edita nome, e-mail e senha do próprio usuário.

    Trocar o e-mail ou a senha exige a senha atual.
    """
    _exigir_proprio_usuario(sessao["usuario"], usuario_id, "Você só pode alterar o seu próprio perfil.")
    nome = dados.nome.strip()
    if not nome:
        raise HTTPException(status_code=422, detail="Informe o seu nome.")
    email = _validar(normalizar_email, dados.email)
    if dados.nova_senha:
        _validar(validar_senha, dados.nova_senha)

    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if usuario is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")

        troca_email = email != (usuario["email"] or "").strip().lower()
        if troca_email or dados.nova_senha:
            if not dados.senha_atual or not verificar_senha(dados.senha_atual, usuario["senha_hash"]):
                raise HTTPException(status_code=403, detail="Senha atual incorreta.")
        if troca_email:
            outro = repositorio.buscar_usuario(conn, email)
            if outro and outro["id"] != usuario_id:
                raise HTTPException(status_code=409, detail="Este e-mail já está em uso por outra conta.")
        else:
            email = usuario["email"]  # mantém exatamente como estava

        novo_hash = gerar_hash(dados.nova_senha) if dados.nova_senha else None
        atualizado = repositorio.atualizar_dados_usuario(conn, usuario_id, nome, email, novo_hash)
        if novo_hash:
            # quem estiver logado com a senha antiga em outro navegador sai
            repositorio.encerrar_outras_sessoes(conn, usuario_id, sessao["token_hash"])
        return atualizado
    finally:
        conn.close()


class AreasUsuario(BaseModel):
    tag: Annotated[List[Annotated[str, Field(min_length=1, max_length=60)]], Field(min_length=1, max_length=20)]


@app.put("/usuarios/{usuario_id}/areas")
def atualizar_areas_usuario(usuario_id: int, dados: AreasUsuario, usuario: UsuarioLogado):
    """Atualiza as áreas de interesse. Só o próprio usuário pode alterar as suas."""
    _exigir_proprio_usuario(usuario, usuario_id, "Você só pode alterar as suas áreas de interesse.")
    areas = list(dict.fromkeys(a.strip() for a in dados.tag if a.strip()))
    if not areas:
        raise HTTPException(status_code=422, detail="Escolha pelo menos uma área.")
    conn = conectar()
    try:
        tag = repositorio.atualizar_areas_usuario(conn, usuario_id, areas)
        if tag is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        return {"id": usuario_id, "tag": tag}
    finally:
        conn.close()


@app.get("/usuarios/{usuario_id}/projetos/meus")
def listar_meus_projetos(usuario_id: int, usuario: UsuarioLogado):
    """Lista os projetos do usuário, separados em 'como solicitante' e 'como membro'."""
    conn = conectar()
    try:
        if repositorio.buscar_usuario_por_id(conn, usuario_id) is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        return repositorio.listar_meus_projetos(conn, usuario_id)
    finally:
        conn.close()


@app.get("/usuarios/{usuario_id}")
def obter_usuario(usuario_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        perfil = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if perfil is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        perfil.pop("senha_hash", None)
        # o front só precisa saber se existe foto; o caminho no servidor não sai daqui
        if perfil.get("foto_perfil"):
            perfil["foto_perfil"] = Path(perfil["foto_perfil"]).name
        return perfil
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Projetos
#
# Qualquer usuário logado vê os dados do projeto, a equipe e o histórico.
# Editar, gerenciar equipe/arquivos e excluir: solicitante ou gerente.
# Mudar o status (aprovar/arquivar): só gerente.
# Arquivos e anexos de comentários: só a equipe (solicitante e membros) e gerentes.
# ---------------------------------------------------------------------------

RepasseRecurso = Literal["CNPJ_SATC", "CPF_COORDENADOR"]
StatusProjeto = Literal["pendente", "aprovado", "arquivado"]
# ODS da ONU vão de 1 a 17; projetos escolhem até 3 ODS e até 3 áreas de interesse.
ListaOds = Annotated[List[Annotated[int, Field(ge=1, le=17)]], Field(max_length=3)]
ListaAreas = Annotated[List[Annotated[str, Field(min_length=1)]], Field(max_length=3)]


class ProjetoCriar(BaseModel):
    # solicitante_id não é aceito: o projeto é sempre de quem está logado (e ele
    # entra na equipe automaticamente). `membros`: ids dos demais integrantes.
    # O coordenador é um usuário (coordenador_id); o nome é preenchido pelo banco.
    nome: str = Field(min_length=1, max_length=255)
    membros: Annotated[List[int], Field(max_length=50)] = []
    descricao: Optional[str] = None
    coordenador_id: int
    valor: Optional[Decimal] = None
    previsao_inicio: Optional[date] = None
    previsao_termino: Optional[date] = None
    edital_id: int
    repasse_recurso: RepasseRecurso
    ods: ListaOds = []
    areas_interesse: ListaAreas = []


class ProjetoAtualizar(BaseModel):
    # Só os campos enviados são alterados; enviar null limpa o campo (ex.: uma data).
    nome: Optional[str] = Field(None, max_length=255)
    descricao: Optional[str] = None
    coordenador_id: Optional[int] = None
    valor: Optional[Decimal] = None
    previsao_inicio: Optional[date] = None
    previsao_termino: Optional[date] = None
    status: Optional[StatusProjeto] = None
    motivo_arquivamento: Optional[str] = Field(None, max_length=300)
    repasse_recurso: Optional[RepasseRecurso] = None
    ods: Optional[ListaOds] = None
    areas_interesse: Optional[ListaAreas] = None


class MembroCriar(BaseModel):
    usuario_id: int


def _conferir_coordenador(conn, coordenador_id: int):
    if repositorio.buscar_usuario_por_id(conn, coordenador_id) is None:
        raise HTTPException(status_code=422, detail="Coordenador não encontrado. Escolha um usuário da lista.")


def _buscar_projeto(conn, projeto_id: int) -> dict:
    projeto = repositorio.buscar_projeto(conn, projeto_id)
    if projeto is None:
        raise HTTPException(status_code=404, detail="Projeto não encontrado")
    return projeto


def _pode_editar_projeto(projeto: dict, usuario: dict) -> bool:
    return _eh_gerente(usuario) or projeto["solicitante_id"] == usuario["id"]


def _exigir_edicao_projeto(projeto: dict, usuario: dict):
    if not _pode_editar_projeto(projeto, usuario):
        raise HTTPException(
            status_code=403, detail="Só o solicitante do projeto ou um gerente pode fazer isso."
        )


def _pode_ver_anexos(conn, projeto: dict, usuario: dict) -> bool:
    return _eh_gerente(usuario) or repositorio.usuario_participa_do_projeto(conn, projeto["id"], usuario["id"])


def _exigir_acesso_aos_anexos(conn, projeto: dict, usuario: dict):
    if not _pode_ver_anexos(conn, projeto, usuario):
        raise HTTPException(
            status_code=403, detail="Só a equipe do projeto e os gerentes podem acessar os arquivos."
        )


async def _ler_criacao_de_projeto(request: Request):
    """Aceita JSON (só os dados) ou multipart/form-data com o campo `dados` (JSON)
    e os arquivos no campo `arquivos`. Devolve (ProjetoCriar, [UploadFile])."""
    try:
        if request.headers.get("content-type", "").startswith("multipart/form-data"):
            form = await request.form()
            arquivos = [a for a in form.getlist("arquivos") if hasattr(a, "filename") and a.filename]
            return ProjetoCriar.model_validate_json(form.get("dados") or "{}"), arquivos
        return ProjetoCriar.model_validate(await request.json()), []
    except ValidationError as erro:
        raise RequestValidationError(erro.errors(include_url=False))
    except ValueError:
        raise HTTPException(status_code=422, detail="Dados do projeto inválidos.")


@app.post("/projetos")
async def criar_projeto(request: Request, usuario: UsuarioLogado):
    """Cria o projeto com equipe e arquivos de uma vez (tudo ou nada).

    Envie multipart/form-data com `dados` = JSON do projeto (incluindo `membros`,
    lista de ids) e um ou mais `arquivos`; ou só o JSON, sem arquivos."""
    projeto, uploads = await _ler_criacao_de_projeto(request)
    if len(uploads) > MAX_ARQUIVOS_POR_ENVIO:
        raise HTTPException(status_code=413, detail=f"Envie no máximo {MAX_ARQUIVOS_POR_ENVIO} arquivos por vez.")
    # confere todos os arquivos antes de tocar no banco
    lidos = [await _ler_upload(a, EXTENSOES_ANEXO, TAMANHO_MAXIMO_ANEXO) for a in uploads]
    gravados: list = []

    def salvar_arquivos(projeto_id):
        salvos = []
        for nome_original, extensao, conteudo in lidos:
            caminho = _caminho_novo(PASTA_UPLOADS / str(projeto_id), extensao)
            caminho.write_bytes(conteudo)
            gravados.append(str(caminho))
            salvos.append((nome_original, str(caminho), len(conteudo)))
        return salvos

    conn = conectar()
    try:
        edital = repositorio.buscar_edital(conn, projeto.edital_id)
        if edital is None or edital.get("em_triagem") or edital.get("isarquivado"):
            raise HTTPException(status_code=404, detail="Edital não encontrado")
        if not edital["submissoes_abertas"]:
            raise HTTPException(
                status_code=409,
                detail=f"O prazo para submeter projetos a este edital terminou em {edital['prazo_submissao']}.",
            )
        if not projeto.nome.strip():
            raise HTTPException(status_code=422, detail="Informe o nome do projeto.")
        _conferir_coordenador(conn, projeto.coordenador_id)
        dados = {**projeto.model_dump(exclude={"membros"}), "nome": projeto.nome.strip(), "solicitante_id": usuario["id"]}
        try:
            novo_id = repositorio.criar_projeto(conn, dados, projeto.membros, salvar_arquivos)
        except repositorio.UsuariosInexistentes:
            raise HTTPException(status_code=422, detail="Algum integrante da equipe não foi encontrado. Escolha os integrantes pela lista.")
        except Exception:
            # o banco desfez tudo; o que já foi gravado em disco sai também
            _apagar_do_disco(gravados, pastas={Path(g).parent for g in gravados})
            raise
        return repositorio.buscar_projeto(conn, novo_id)
    finally:
        conn.close()


@app.get("/projetos")
def listar_projetos(usuario: UsuarioLogado, usuario_id: Optional[int] = None, edital_id: Optional[int] = None):
    """Lista projetos. Filtra opcionalmente por ?usuario_id=... e/ou ?edital_id=..."""
    conn = conectar()
    try:
        return repositorio.listar_projetos(conn, usuario_id, edital_id)
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}")
def detalhar_projeto(projeto_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        projeto = _buscar_projeto(conn, projeto_id)
        # o front usa para decidir o que mostrar; quem decide de verdade é a API
        projeto["pode_editar"] = _pode_editar_projeto(projeto, usuario)
        projeto["pode_ver_anexos"] = _pode_ver_anexos(conn, projeto, usuario)
        # equipe (inclui o solicitante) e gerentes comentam; a regra é a mesma dos anexos
        projeto["pode_comentar"] = projeto["pode_ver_anexos"]
        return projeto
    finally:
        conn.close()


@app.put("/projetos/{projeto_id}")
def atualizar_projeto(projeto_id: int, projeto: ProjetoAtualizar, usuario: UsuarioLogado):
    conn = conectar()
    try:
        atual = _buscar_projeto(conn, projeto_id)
        _exigir_edicao_projeto(atual, usuario)
        dados = projeto.model_dump(exclude_unset=True)
        if dados.get("status") is not None and not _eh_gerente(usuario):
            raise HTTPException(status_code=403, detail="Só gerentes podem aprovar ou arquivar projetos.")
        if "nome" in dados:
            if not (dados["nome"] or "").strip():
                raise HTTPException(status_code=422, detail="O nome do projeto não pode ficar vazio.")
            dados["nome"] = dados["nome"].strip()
        if "coordenador_id" in dados:
            if dados["coordenador_id"] is None:
                raise HTTPException(status_code=422, detail="O projeto precisa de um coordenador.")
            _conferir_coordenador(conn, dados["coordenador_id"])
        if "status" in dados and dados["status"] is None:
            raise HTTPException(status_code=422, detail="Informe o status do projeto.")
        dados["usuario_id"] = usuario["id"]  # autor da mudança, para o histórico
        atualizado = repositorio.atualizar_projeto(conn, projeto_id, dados)
        if atualizado is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        return atualizado
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}")
def deletar_projeto(projeto_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_edicao_projeto(_buscar_projeto(conn, projeto_id), usuario)
        removido_id, caminhos = repositorio.deletar_projeto(conn, projeto_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        _apagar_do_disco(caminhos, pastas=[PASTA_UPLOADS / str(projeto_id)])
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()


# --- Membros (sub-recurso de projetos) --------------------------------------

@app.post("/projetos/{projeto_id}/membros")
def adicionar_membro(projeto_id: int, membro: MembroCriar, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_edicao_projeto(_buscar_projeto(conn, projeto_id), usuario)
        novo = repositorio.adicionar_membro(conn, projeto_id, membro.usuario_id)
        if novo is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        return novo
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}/membros")
def listar_membros(projeto_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        return repositorio.listar_membros(conn, projeto_id)
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}/membros/{membro_id}")
def remover_membro(projeto_id: int, membro_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_edicao_projeto(_buscar_projeto(conn, projeto_id), usuario)
        membro = repositorio.buscar_membro(conn, projeto_id, membro_id)
        if membro is None:
            raise HTTPException(status_code=404, detail="Membro não encontrado")
        if membro["eh_solicitante"]:
            raise HTTPException(status_code=409, detail="O solicitante faz parte da equipe e não pode ser removido.")
        removido_id = repositorio.remover_membro(conn, projeto_id, membro_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Membro não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()


# --- Arquivos (sub-recurso de projetos) --------------------------------------
# Só por upload: não existe rota que aceite um caminho de arquivo vindo do cliente.

@app.post("/projetos/{projeto_id}/arquivos/upload")
async def enviar_arquivos(projeto_id: int, usuario: UsuarioLogado, arquivos: List[UploadFile] = File(...)):
    """Recebe um ou mais arquivos (multipart/form-data, campo 'arquivos'),
    salva em disco e registra a referência no banco."""
    conn = conectar()
    try:
        _exigir_edicao_projeto(_buscar_projeto(conn, projeto_id), usuario)

        # confere todos antes de gravar qualquer um
        lidos = [await _ler_upload(a, EXTENSOES_ANEXO, TAMANHO_MAXIMO_ANEXO) for a in arquivos]

        salvos = []
        for nome_original, extensao, conteudo in lidos:
            caminho = _caminho_novo(PASTA_UPLOADS / str(projeto_id), extensao)
            caminho.write_bytes(conteudo)
            novo_id = repositorio.adicionar_arquivo(
                conn, projeto_id, nome_original, str(caminho), len(conteudo)
            )
            salvos.append({
                "id": novo_id,
                "nome_arquivo": nome_original,
                "tamanho_bytes": len(conteudo),
            })
        return salvos
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}/arquivos")
def listar_arquivos(projeto_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_acesso_aos_anexos(conn, _buscar_projeto(conn, projeto_id), usuario)
        arquivos = repositorio.listar_arquivos(conn, projeto_id)
        for a in arquivos:
            a.pop("caminho_arquivo", None)
        return arquivos
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}/arquivos/{arquivo_id}")
def remover_arquivo(projeto_id: int, arquivo_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_edicao_projeto(_buscar_projeto(conn, projeto_id), usuario)
        caminho = repositorio.remover_arquivo(conn, projeto_id, arquivo_id)
        if caminho is None:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado")
        _apagar_do_disco([caminho])
        return {"id": arquivo_id, "removido": True}
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}/arquivos/{arquivo_id}/download")
def baixar_arquivo(projeto_id: int, arquivo_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_acesso_aos_anexos(conn, _buscar_projeto(conn, projeto_id), usuario)
        arquivo = repositorio.buscar_arquivo(conn, arquivo_id)
        if arquivo is None or arquivo["projeto_id"] != projeto_id:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado")
        return _enviar_arquivo(arquivo["caminho_arquivo"], arquivo["nome_arquivo"])
    finally:
        conn.close()


# --- Histórico (sub-recurso de projetos) --------------------------------------

@app.get("/projetos/{projeto_id}/historico")
def obter_historico(projeto_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _buscar_projeto(conn, projeto_id)
        return repositorio.listar_historico(conn, projeto_id)
    finally:
        conn.close()


async def _salvar_anexo_historico(arquivo: Optional[UploadFile]):
    if arquivo is None:
        return None, None, None
    nome_original, extensao, conteudo = await _ler_upload(arquivo, EXTENSOES_ANEXO, TAMANHO_MAXIMO_ANEXO)
    caminho = _caminho_novo(PASTA_UPLOADS_HISTORICO, extensao)
    caminho.write_bytes(conteudo)
    return nome_original, str(caminho), len(conteudo)


@app.post("/projetos/{projeto_id}/comentarios")
async def enviar_comentario(
    projeto_id: int,
    usuario: UsuarioLogado,
    mensagem: str = Form(..., max_length=5000),
    arquivo: Optional[UploadFile] = File(None),
):
    conn = conectar()
    try:
        _buscar_projeto(conn, projeto_id)

        if not mensagem.strip():
            raise HTTPException(status_code=400, detail="Comentário não pode ser vazio")

        if not (_eh_gerente(usuario) or repositorio.usuario_participa_do_projeto(conn, projeto_id, usuario["id"])):
            raise HTTPException(status_code=403, detail="Você não tem permissão para comentar neste projeto")

        anexo_nome, anexo_caminho, anexo_tamanho = await _salvar_anexo_historico(arquivo)
        novo = repositorio.criar_comentario(
            conn, projeto_id, usuario["id"], mensagem.strip(), anexo_nome, anexo_caminho, anexo_tamanho
        )
        return {"id": novo["id"], "criado_em": novo["criado_em"], "anexo_nome": anexo_nome, "anexo_tamanho": anexo_tamanho}
    finally:
        conn.close()


@app.post("/projetos/{projeto_id}/comentarios/{comentario_id}/resposta")
async def enviar_resposta(
    projeto_id: int,
    comentario_id: int,
    usuario: UsuarioLogado,
    mensagem: str = Form(..., max_length=5000),
    arquivo: Optional[UploadFile] = File(None),
):
    conn = conectar()
    try:
        projeto = _buscar_projeto(conn, projeto_id)

        if not mensagem.strip():
            raise HTTPException(status_code=400, detail="Resposta não pode ser vazia")

        if not _pode_editar_projeto(projeto, usuario):
            raise HTTPException(status_code=403, detail="Só o criador do projeto ou um gerente pode responder")

        comentario = repositorio.buscar_item_historico(conn, comentario_id)
        if comentario is None or comentario["projeto_id"] != projeto_id:
            raise HTTPException(status_code=404, detail="Comentário não encontrado")
        if comentario["tipo"] != "comentario":
            raise HTTPException(status_code=400, detail="Só é possível responder a comentários")

        anexo_nome, anexo_caminho, anexo_tamanho = await _salvar_anexo_historico(arquivo)
        nova = repositorio.criar_resposta(
            conn, projeto_id, usuario["id"], comentario_id, mensagem.strip(), anexo_nome, anexo_caminho, anexo_tamanho
        )
        return {"id": nova["id"], "criado_em": nova["criado_em"], "anexo_nome": anexo_nome, "anexo_tamanho": anexo_tamanho}
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}/historico/{item_id}")
def excluir_comentario_ou_resposta(projeto_id: int, item_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _buscar_projeto(conn, projeto_id)

        item = repositorio.buscar_item_historico(conn, item_id)
        if item is None or item["projeto_id"] != projeto_id:
            raise HTTPException(status_code=404, detail="Item não encontrado")
        if item["tipo"] not in ("comentario", "resposta"):
            raise HTTPException(status_code=400, detail="Este item não pode ser excluído")

        if not (item["usuario_id"] == usuario["id"] or _eh_gerente(usuario)):
            raise HTTPException(status_code=403, detail="Você não tem permissão para excluir este item")

        removido_id = repositorio.excluir_item_historico(conn, projeto_id, item_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Item não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}/historico/{item_id}/anexo")
def baixar_anexo_historico(projeto_id: int, item_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        _exigir_acesso_aos_anexos(conn, _buscar_projeto(conn, projeto_id), usuario)
        item = repositorio.buscar_item_historico(conn, item_id)
        if item is None or item["projeto_id"] != projeto_id or not item.get("anexo_caminho"):
            raise HTTPException(status_code=404, detail="Anexo não encontrado")
        return _enviar_arquivo(item["anexo_caminho"], item["anexo_nome"])
    finally:
        conn.close()


# --- Dashboard (somente GERENTE) --------------------------------------------

@app.get("/dashboard")
def obter_dashboard(gerente: GerenteLogado):
    """Indicadores agregados de editais, triagem e projetos para a diretoria."""
    conn = conectar()
    try:
        return repositorio.dados_dashboard(conn)
    finally:
        conn.close()


# --- Notificações ------------------------------------------

@app.get("/usuarios/{usuario_id}/notificacoes")
def listar_notificacoes(usuario_id: int, usuario: UsuarioLogado):
    _exigir_proprio_usuario(usuario, usuario_id, "Você só pode ver as suas notificações.")
    conn = conectar()
    try:
        # o sino consulta as notificações em toda página: serve como sinal de acesso
        try:
            repositorio.registrar_acesso(conn, usuario_id)
        except Exception:
            conn.rollback()
        return repositorio.listar_notificacoes(conn, usuario_id)
    finally:
        conn.close()


@app.patch("/notificacoes/{notificacao_id}/lida")
def marcar_notificacao_lida(notificacao_id: int, usuario: UsuarioLogado):
    conn = conectar()
    try:
        atualizado_id = repositorio.marcar_notificacao_lida(conn, notificacao_id, usuario["id"])
        if atualizado_id is None:
            raise HTTPException(status_code=404, detail="Notificação não encontrada")
        return {"id": atualizado_id, "lida": True}
    finally:
        conn.close()
