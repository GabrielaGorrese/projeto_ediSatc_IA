# API web que lê os editais do banco e entrega em JSON para o front-end.
from fastapi import FastAPI, HTTPException, BackgroundTasks, Query, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from typing import Annotated, List, Literal, Optional
from pathlib import Path
from decimal import Decimal
import uuid
from banco.conexao import conectar
from banco import repositorio
from pipeline import executar_pipeline
from auth import gerar_hash, verificar_senha
from datetime import date
from contextlib import asynccontextmanager, suppress
import asyncio

PASTA_UPLOADS = Path(__file__).parent / "uploads" / "projetos"
PASTA_UPLOADS_PERFIL = Path(__file__).parent / "uploads" / "perfil"
PASTA_UPLOADS_HISTORICO = Path(__file__).parent / "uploads" / "historico"
PASTA_UPLOADS_EDITAIS = Path(__file__).parent / "uploads" / "editais"
TAMANHO_MAXIMO_ARQUIVO_EDITAL = 25 * 1024 * 1024  # 25 MB por arquivo


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Garante a coluna/tabela da triagem de editais (idempotente). Se o banco
    # estiver fora do ar, a API sobe mesmo assim e cada requisição reporta o erro.
    try:
        conn = conectar()
        try:
            repositorio.garantir_migracoes(conn)
        finally:
            conn.close()
    except Exception as erro:
        print(f"AVISO: não foi possível aplicar as migrações do banco: {erro}")

    tarefa_alertas = asyncio.create_task(_verificar_avaliacoes_atrasadas_periodicamente())
    yield
    tarefa_alertas.cancel()
    with suppress(asyncio.CancelledError):
        await tarefa_alertas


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

# Libera o front-end a chamar a API (CORS). Em produção, restrinja os domínios.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://probable-broccoli-9r967jx7wwwc77-5173.app.github.dev"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


@app.get("/teste")
def teste():
    return {"ok": True}


@app.get("/editais")
def listar_editais(tag: List[str] = Query(default=[])):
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
def detalhar_edital(edital_id: int, usuario_id: Optional[int] = None, visualizacao: bool = False):
    """Mostra um edital específico.

    Com `?usuario_id=...&visualizacao=true` (página do edital), conta uma visualização
    para os indicadores de engajamento do dashboard.
    """
    conn = conectar()
    try:
        edital = _buscar_edital_publico(conn, edital_id)
        if visualizacao and usuario_id:
            try:
                repositorio.registrar_visualizacao_edital(conn, edital_id, usuario_id)
            except Exception as exc:  # métrica não pode derrubar a página
                conn.rollback()
                print(f"[aviso] visualização não registrada: {exc}")
        return edital
    finally:
        conn.close()


@app.delete("/editais/{edital_id}")
def deletar_edital(edital_id: int):
    conn = conectar()
    try:
        _buscar_edital_publico(conn, edital_id)
        removido_id = repositorio.deletar_edital(conn, edital_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Edital não encontrado")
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
# A identificação segue o padrão do resto da API: o front envia ?usuario_id=
# e o cargo é conferido no banco.
# ---------------------------------------------------------------------------

def exigir_gerente(conn, usuario_id: int):
    usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
    if usuario is None:
        raise HTTPException(status_code=401, detail="Usuário não identificado.")
    if usuario.get("cargo") != "GERENTE":
        raise HTTPException(status_code=403, detail="Acesso restrito a gerentes.")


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
    usuario_id: int = Query(...),
    situacao: Literal["pendentes", "arquivados"] = Query("pendentes"),
):
    """Editais aguardando decisão ou descartados (só gerentes)."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        return repositorio.listar_editais_triagem(conn, situacao)
    finally:
        conn.close()


@app.get("/triagem/editais/contagem")
def contar_editais_triagem(usuario_id: int = Query(...)):
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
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
def criar_edital_triagem(dados: EditalTriagemCriar, usuario_id: int = Query(...)):
    """Cadastro manual: o edital entra nos pendentes, como os que vêm do pipeline."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        campos = dados.model_dump(exclude_unset=True)
        _conferir_obrigatorios(campos)
        try:
            novo = repositorio.criar_edital_triagem(conn, campos)
        except repositorio.LinkDuplicado:
            raise HTTPException(status_code=409, detail=MSG_LINK_DUPLICADO)
        _notificar_sem_falhar(
            conn, repositorio.notificar_edital_em_triagem, novo["titulo"], criador_id=usuario_id
        )
        novo.pop("resumo_completo", None)
        novo["arquivos"] = []
        return novo
    finally:
        conn.close()


# Declarada antes de /triagem/editais/{edital_id} para "novo" não cair nela.
@app.get("/triagem/editais/novo")
def modelo_edital_triagem(usuario_id: int = Query(...)):
    """Edital vazio com as colunas deste banco: o formulário de cadastro só mostra
    os campos que existem, igual ao de revisão."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        modelo = {c: None for c in repositorio.colunas_editais(conn) if c != "resumo_completo"}
        modelo["arquivos"] = []
        return modelo
    finally:
        conn.close()


@app.get("/triagem/editais/{edital_id}")
def detalhar_edital_triagem(edital_id: int, usuario_id: int = Query(...)):
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        edital = _buscar_edital_em_triagem(conn, edital_id)
        edital.pop("resumo_completo", None)
        edital["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        return edital
    finally:
        conn.close()


@app.patch("/triagem/editais/{edital_id}")
def editar_edital_triagem(edital_id: int, dados: EditalTriagemAtualizar, usuario_id: int = Query(...)):
    """Corrige os textos do edital enquanto ele está em triagem."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_em_triagem(conn, edital_id)
        campos = dados.model_dump(exclude_unset=True)
        _conferir_obrigatorios(campos)
        try:
            atualizado = repositorio.atualizar_edital_triagem(conn, edital_id, campos)
        except repositorio.LinkDuplicado:
            raise HTTPException(status_code=409, detail=MSG_LINK_DUPLICADO)
        if atualizado is None:
            raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
        atualizado.pop("resumo_completo", None)
        atualizado["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        return atualizado
    finally:
        conn.close()


@app.post("/triagem/editais/{edital_id}/aceitar")
def aceitar_edital_triagem(edital_id: int, usuario_id: int = Query(...)):
    """Aceita o edital: ele passa a aparecer na lista normal para colaboradores e gerentes."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_em_triagem(conn, edital_id)
        if repositorio.decidir_triagem(conn, edital_id, aceitar=True) is None:
            raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
        _notificar_sem_falhar(
            conn, repositorio.notificar_edital_aceito_por_area, edital_id, aprovador_id=usuario_id
        )
        return {"id": edital_id, "situacao": "aceito"}
    finally:
        conn.close()


@app.post("/triagem/editais/{edital_id}/descartar")
def descartar_edital_triagem(
    edital_id: int, usuario_id: int = Query(...), motivo: Optional[str] = Query(None, max_length=300)
):
    """Descarta o edital: ele vai para a seção de arquivados (com o motivo, se informado)."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_em_triagem(conn, edital_id)
        motivo = (motivo or "").strip() or None
        if repositorio.decidir_triagem(conn, edital_id, aceitar=False, motivo=motivo) is None:
            raise HTTPException(status_code=409, detail="Este edital já passou pela triagem.")
        return {"id": edital_id, "situacao": "descartado"}
    finally:
        conn.close()


@app.post("/triagem/editais/{edital_id}/desarquivar")
def desarquivar_edital_triagem(edital_id: int, usuario_id: int = Query(...)):
    """Devolve um edital descartado para os pendentes da triagem."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        if repositorio.desarquivar_edital_triagem(conn, edital_id) is None:
            raise HTTPException(status_code=409, detail="Este edital não está arquivado.")
        return {"id": edital_id, "situacao": "pendente"}
    finally:
        conn.close()


async def _salvar_arquivos_edital(conn, edital_id: int, arquivos: List[UploadFile]):
    pasta = PASTA_UPLOADS_EDITAIS / str(edital_id)
    pasta.mkdir(parents=True, exist_ok=True)

    salvos = []
    for arquivo in arquivos:
        conteudo = await arquivo.read()
        if len(conteudo) > TAMANHO_MAXIMO_ARQUIVO_EDITAL:
            raise HTTPException(
                status_code=413,
                detail=f"'{arquivo.filename}' passa do limite de 25 MB.",
            )
        nome_original = Path(arquivo.filename or "arquivo").name  # tira qualquer caminho do nome
        caminho = pasta / f"{uuid.uuid4().hex}_{nome_original}"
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
    usuario_id: int = Query(...),
    arquivos: List[UploadFile] = File(...),
):
    """Anexa um ou mais arquivos (multipart, campo 'arquivos') a um edital em triagem."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_em_triagem(conn, edital_id)
        return await _salvar_arquivos_edital(conn, edital_id, arquivos)
    finally:
        conn.close()


@app.delete("/triagem/editais/{edital_id}/arquivos/{arquivo_id}")
def remover_arquivo_edital(edital_id: int, arquivo_id: int, usuario_id: int = Query(...)):
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_em_triagem(conn, edital_id)
        return _remover_arquivo_edital(conn, edital_id, arquivo_id)
    finally:
        conn.close()


# --- Edição de editais já publicados (somente GERENTE) ----------------------
# Mesmos campos da triagem; as mudanças aparecem na hora para todos.

@app.get("/editais/{edital_id}/edicao")
def detalhar_edital_para_edicao(edital_id: int, usuario_id: int = Query(...)):
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        edital = _buscar_edital_publicado(conn, edital_id)
        edital.pop("resumo_completo", None)
        edital["arquivos"] = repositorio.listar_arquivos_edital(conn, edital_id)
        return edital
    finally:
        conn.close()


@app.patch("/editais/{edital_id}")
def editar_edital_publicado(edital_id: int, dados: EditalTriagemAtualizar, usuario_id: int = Query(...)):
    """Corrige os dados de um edital que já passou pela triagem."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_publicado(conn, edital_id)
        campos = dados.model_dump(exclude_unset=True)
        _conferir_obrigatorios(campos)
        try:
            atualizado = repositorio.atualizar_edital_triagem(conn, edital_id, campos, publicado=True)
        except repositorio.LinkDuplicado:
            raise HTTPException(status_code=409, detail=MSG_LINK_DUPLICADO)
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
    usuario_id: int = Query(...),
    arquivos: List[UploadFile] = File(...),
):
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_publicado(conn, edital_id)
        return await _salvar_arquivos_edital(conn, edital_id, arquivos)
    finally:
        conn.close()


@app.delete("/editais/{edital_id}/arquivos/{arquivo_id}")
def remover_arquivo_edital_publicado(edital_id: int, arquivo_id: int, usuario_id: int = Query(...)):
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        _buscar_edital_publicado(conn, edital_id)
        return _remover_arquivo_edital(conn, edital_id, arquivo_id)
    finally:
        conn.close()


# --- Arquivos extras de um edital (leitura) ---------------------------------
# Editais aceitos: qualquer usuário. Editais ainda em triagem: só gerentes
# (informando ?usuario_id=).

def _exigir_acesso_aos_arquivos(conn, edital_id: int, usuario_id: Optional[int]):
    edital = repositorio.buscar_edital(conn, edital_id)
    if edital is None:
        raise HTTPException(status_code=404, detail="Edital não encontrado")
    if edital.get("em_triagem"):
        if usuario_id is None or not repositorio.usuario_e_gerente(conn, usuario_id):
            raise HTTPException(status_code=404, detail="Edital não encontrado")


@app.get("/editais/{edital_id}/arquivos")
def listar_arquivos_edital(edital_id: int, usuario_id: Optional[int] = None):
    conn = conectar()
    try:
        _exigir_acesso_aos_arquivos(conn, edital_id, usuario_id)
        return repositorio.listar_arquivos_edital(conn, edital_id)
    finally:
        conn.close()


@app.get("/editais/{edital_id}/arquivos/{arquivo_id}/download")
def baixar_arquivo_edital(edital_id: int, arquivo_id: int, usuario_id: Optional[int] = None):
    conn = conectar()
    try:
        _exigir_acesso_aos_arquivos(conn, edital_id, usuario_id)
        arquivo = repositorio.buscar_arquivo_edital(conn, arquivo_id)
        if arquivo is None or arquivo["edital_id"] != edital_id:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado")
        if not Path(arquivo["caminho_arquivo"]).is_file():
            raise HTTPException(status_code=404, detail="Arquivo não encontrado no servidor")
        return FileResponse(arquivo["caminho_arquivo"], filename=arquivo["nome_arquivo"])
    finally:
        conn.close()



@app.post("/pipeline/executar")
def rodar_pipeline(
    tarefas: BackgroundTasks,
    usuario_id: int = Query(...),
    fonte: List[str] = Query(default=[]),
):
    """Dispara o scraping+resumo+banco em segundo plano para as fontes escolhidas
    (só gerentes). Aceita um ou mais ?fonte=... (FAPESC, FINEP, CNPQ, CAPES).
    Sem fonte, usa FAPESC.
    """
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
    finally:
        conn.close()
    tarefas.add_task(executar_pipeline, fonte)
    return {"mensagem": "Busca iniciada em segundo plano. Os editais novos ficam em triagem até um gerente aceitá-los."}


class CredenciaisUsuario(BaseModel):
    email: str
    senha: str
    tag: List[str] = []
    nome: Optional[str] = None



@app.post("/registrar")
def registrar_usuario(credenciais: CredenciaisUsuario):
    conn = conectar()
    try:
        if repositorio.buscar_usuario(conn, credenciais.email):
            raise HTTPException(status_code=400, detail="Email já registrado.")
        senha_hash = gerar_hash(credenciais.senha)
        novo_id = repositorio.criar_usuario(
            conn, credenciais.email, senha_hash, credenciais.tag,
            cargo="COLABORADOR", nome=credenciais.nome,
        )
        return {
            "id": novo_id, "email": credenciais.email, "nome": credenciais.nome,
            "tag": credenciais.tag, "cargo": "COLABORADOR",
        }
    finally:
        conn.close()


@app.post("/login")
def login_usuario(credenciais: CredenciaisUsuario):
    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario(conn, credenciais.email)
        if not usuario or not verificar_senha(credenciais.senha, usuario["senha_hash"]):
            raise HTTPException(status_code=401, detail="Credenciais inválidas.")
        repositorio.registrar_acesso(conn, usuario["id"])
        return {
            "id": usuario["id"],
            "email": usuario["email"],
            "nome": usuario["nome"],
            "tag": usuario["tag"],
            "cargo": usuario["cargo"],
        }
    finally:
        conn.close()
        

@app.get("/usuarios/buscar")
def buscar_usuarios(q: str = Query(..., min_length=2)):
    conn = conectar()
    try:
        return repositorio.buscar_usuarios_por_nome(conn, q)
    finally:
        conn.close()

TIPOS_PERMITIDOS = {"image/jpeg", "image/png", "image/webp"}
TAMANHO_MAXIMO = 5 * 1024 * 1024

@app.post("/usuarios/{usuario_id}/foto")
async def enviar_foto_perfil(usuario_id: int, foto: UploadFile = File(...)):
    conn = conectar()
    try:
        if repositorio.buscar_usuario_por_id(conn, usuario_id) is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")

        PASTA_UPLOADS_PERFIL.mkdir(parents=True, exist_ok=True)

        extensao = Path(foto.filename).suffix
        nome_no_disco = f"{usuario_id}_{uuid.uuid4().hex}{extensao}"
        caminho = PASTA_UPLOADS_PERFIL / nome_no_disco

        conteudo = await foto.read()
        caminho.write_bytes(conteudo)

        repositorio.atualizar_foto_perfil(conn, usuario_id, str(caminho))
        return {"usuario_id": usuario_id, "foto_perfil": nome_no_disco}
    finally:
        conn.close()


@app.get("/usuarios/{usuario_id}/foto")
def baixar_foto_perfil(usuario_id: int):
    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if usuario is None or not usuario.get("foto_perfil"):
            raise HTTPException(status_code=404, detail="Foto não encontrada")
        return FileResponse(usuario["foto_perfil"])
    finally:
        conn.close()

class DadosUsuario(BaseModel):
    nome: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=255)
    senha_atual: Optional[str] = None
    nova_senha: Optional[str] = Field(None, min_length=6, max_length=128)


@app.put("/usuarios/{usuario_id}")
def atualizar_dados_usuario(usuario_id: int, dados: DadosUsuario, autor_id: int = Query(...)):
    """Edita nome, e-mail e senha do próprio usuário.

    Trocar o e-mail ou a senha exige a senha atual.
    """
    if autor_id != usuario_id:
        raise HTTPException(status_code=403, detail="Você só pode alterar o seu próprio perfil.")
    nome = dados.nome.strip()
    email = dados.email.strip()
    if not nome:
        raise HTTPException(status_code=422, detail="Informe o seu nome.")
    if "@" not in email or email.startswith("@") or email.endswith("@"):
        raise HTTPException(status_code=422, detail="Informe um e-mail válido.")

    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if usuario is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")

        troca_email = email != (usuario["email"] or "")
        if troca_email or dados.nova_senha:
            if not dados.senha_atual or not verificar_senha(dados.senha_atual, usuario["senha_hash"]):
                raise HTTPException(status_code=403, detail="Senha atual incorreta.")
        if troca_email:
            outro = repositorio.buscar_usuario(conn, email)
            if outro and outro["id"] != usuario_id:
                raise HTTPException(status_code=409, detail="Este e-mail já está em uso por outra conta.")

        novo_hash = gerar_hash(dados.nova_senha) if dados.nova_senha else None
        return repositorio.atualizar_dados_usuario(conn, usuario_id, nome, email, novo_hash)
    finally:
        conn.close()


class AreasUsuario(BaseModel):
    tag: Annotated[List[Annotated[str, Field(min_length=1, max_length=60)]], Field(min_length=1, max_length=20)]


@app.put("/usuarios/{usuario_id}/areas")
def atualizar_areas_usuario(usuario_id: int, dados: AreasUsuario, autor_id: int = Query(...)):
    """Atualiza as áreas de interesse. Só o próprio usuário pode alterar as suas."""
    if autor_id != usuario_id:
        raise HTTPException(status_code=403, detail="Você só pode alterar as suas áreas de interesse.")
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
def listar_meus_projetos(usuario_id: int):
    """Lista os projetos do usuário, separados em 'como solicitante' e 'como membro'."""
    conn = conectar()
    try:
        if repositorio.buscar_usuario_por_id(conn, usuario_id) is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        return repositorio.listar_meus_projetos(conn, usuario_id)
    finally:
        conn.close()

@app.get("/usuarios/{usuario_id}")
def obter_usuario(usuario_id: int):
    conn = conectar()
    try:
        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if usuario is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        usuario.pop("senha_hash", None)
        return usuario
    finally:
        conn.close()

# ---------------------------------------------------------------------------
# Projetos
# ---------------------------------------------------------------------------

RepasseRecurso = Literal["CNPJ_SATC", "CPF_COORDENADOR"]
# ODS da ONU vão de 1 a 17; projetos escolhem até 3 ODS e até 3 áreas de interesse.
ListaOds = Annotated[List[Annotated[int, Field(ge=1, le=17)]], Field(max_length=3)]
ListaAreas = Annotated[List[Annotated[str, Field(min_length=1)]], Field(max_length=3)]


class ProjetoCriar(BaseModel):
    nome: str
    descricao: Optional[str] = None
    solicitante_id: int
    coordenador: str
    valor: Optional[Decimal] = None
    previsao_inicio: Optional[date] = None
    previsao_termino: Optional[date] = None
    edital_id: int
    usuario_id: int
    repasse_recurso: RepasseRecurso
    ods: ListaOds = []
    areas_interesse: ListaAreas = []


class ProjetoAtualizar(BaseModel):
    nome: Optional[str] = None
    descricao: Optional[str] = None
    solicitante: Optional[str] = None
    coordenador: Optional[str] = None
    valor: Optional[Decimal] = None
    previsao_inicio: Optional[date] = None
    previsao_termino: Optional[date] = None
    status: Optional[str] = None
    motivo_arquivamento: Optional[str] = Field(None, max_length=300)
    usuario_id: Optional[int] = None
    repasse_recurso: Optional[RepasseRecurso] = None
    ods: Optional[ListaOds] = None
    areas_interesse: Optional[ListaAreas] = None


class MembroCriar(BaseModel):
    usuario_id: int


@app.post("/projetos")
def criar_projeto(projeto: ProjetoCriar):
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
        novo_id = repositorio.criar_projeto(conn, projeto.model_dump())
        return repositorio.buscar_projeto(conn, novo_id)
    finally:
        conn.close()


@app.get("/projetos")
def listar_projetos(usuario_id: Optional[int] = None, edital_id: Optional[int] = None):
    """Lista projetos. Filtra opcionalmente por ?usuario_id=... e/ou ?edital_id=..."""
    conn = conectar()
    try:
        return repositorio.listar_projetos(conn, usuario_id, edital_id)
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}")
def detalhar_projeto(projeto_id: int):
    conn = conectar()
    try:
        projeto = repositorio.buscar_projeto(conn, projeto_id)
        if projeto is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        return projeto
    finally:
        conn.close()


@app.put("/projetos/{projeto_id}")
def atualizar_projeto(projeto_id: int, projeto: ProjetoAtualizar):
    conn = conectar()
    try:
        atualizado = repositorio.atualizar_projeto(
            conn, projeto_id, projeto.model_dump(exclude_unset=True))
        if atualizado is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        return atualizado
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}")
def deletar_projeto(projeto_id: int):
    conn = conectar()
    try:
        removido_id = repositorio.deletar_projeto(conn, projeto_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()


# --- Membros (sub-recurso de projetos) --------------------------------------

@app.post("/projetos/{projeto_id}/membros")
def adicionar_membro(projeto_id: int, membro: MembroCriar):
    conn = conectar()
    try:
        if repositorio.buscar_projeto(conn, projeto_id) is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        novo = repositorio.adicionar_membro(conn, projeto_id, membro.usuario_id)
        if novo is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")
        return novo
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}/membros")
def listar_membros(projeto_id: int):
    conn = conectar()
    try:
        return repositorio.listar_membros(conn, projeto_id)
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}/membros/{membro_id}")
def remover_membro(projeto_id: int, membro_id: int):
    conn = conectar()
    try:
        removido_id = repositorio.remover_membro(conn, projeto_id, membro_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Membro não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()


# --- Arquivos (sub-recurso de projetos) --------------------------------------

class ArquivoCriar(BaseModel):
    nome_arquivo: str
    caminho_arquivo: str
    tamanho_bytes: Optional[int] = None


@app.post("/projetos/{projeto_id}/arquivos")
def adicionar_arquivo(projeto_id: int, arquivo: ArquivoCriar):
    conn = conectar()
    try:
        if repositorio.buscar_projeto(conn, projeto_id) is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        novo_id = repositorio.adicionar_arquivo(
            conn, projeto_id, arquivo.nome_arquivo,
            arquivo.caminho_arquivo, arquivo.tamanho_bytes,
        )
        return {"id": novo_id, "projeto_id": projeto_id, **arquivo.model_dump()}
    finally:
        conn.close()


@app.post("/projetos/{projeto_id}/arquivos/upload")
async def enviar_arquivos(projeto_id: int, arquivos: List[UploadFile] = File(...)):
    """Recebe um ou mais arquivos (multipart/form-data, campo 'arquivos'),
    salva em disco e registra a referência no banco."""
    conn = conectar()
    try:
        if repositorio.buscar_projeto(conn, projeto_id) is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")

        pasta_projeto = PASTA_UPLOADS / str(projeto_id)
        pasta_projeto.mkdir(parents=True, exist_ok=True)

        salvos = []
        for arquivo in arquivos:
            nome_no_disco = f"{uuid.uuid4().hex}_{arquivo.filename}"
            caminho = pasta_projeto / nome_no_disco
            conteudo = await arquivo.read()
            caminho.write_bytes(conteudo)

            novo_id = repositorio.adicionar_arquivo(
                conn, projeto_id, arquivo.filename, str(caminho), len(conteudo)
            )
            salvos.append({
                "id": novo_id,
                "nome_arquivo": arquivo.filename,
                "tamanho_bytes": len(conteudo),
            })
        return salvos
    finally:
        conn.close()


@app.get("/projetos/{projeto_id}/arquivos")
def listar_arquivos(projeto_id: int):
    conn = conectar()
    try:
        return repositorio.listar_arquivos(conn, projeto_id)
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}/arquivos/{arquivo_id}")
def remover_arquivo(projeto_id: int, arquivo_id: int):
    conn = conectar()
    try:
        removido_id = repositorio.remover_arquivo(conn, projeto_id, arquivo_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()

@app.get("/projetos/{projeto_id}/arquivos/{arquivo_id}/download")
def baixar_arquivo(projeto_id: int, arquivo_id: int):
    conn = conectar()
    try:
        arquivo = repositorio.buscar_arquivo(conn, arquivo_id)
        if arquivo is None or arquivo["projeto_id"] != projeto_id:
            raise HTTPException(status_code=404, detail="Arquivo não encontrado")
        return FileResponse(arquivo["caminho_arquivo"], filename=arquivo["nome_arquivo"])
    finally:
        conn.close()


PASTA_FRONT = Path(__file__).parent.parent / "frontend"
if PASTA_FRONT.is_dir():
    app.mount("/", StaticFiles(directory=PASTA_FRONT, html=True), name="frontend")

# --- Histórico (sub-recurso de projetos) --------------------------------------

class ComentarioCriar(BaseModel):
    usuario_id: int
    mensagem: str

class RespostaCriar(BaseModel):
    usuario_id: int
    mensagem: str


@app.get("/projetos/{projeto_id}/historico")
async def obter_historico(projeto_id: int):
    conn = conectar()
    try:
        if repositorio.buscar_projeto(conn, projeto_id) is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")
        return repositorio.listar_historico(conn, projeto_id)
    finally:
        conn.close()


@app.post("/projetos/{projeto_id}/comentarios")
async def enviar_comentario(
    projeto_id: int,
    usuario_id: int = Form(...),
    mensagem: str = Form(...),
    arquivo: Optional[UploadFile] = File(None),
):
    conn = conectar()
    try:
        if repositorio.buscar_projeto(conn, projeto_id) is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")

        if not mensagem.strip():
            raise HTTPException(status_code=400, detail="Comentário não pode ser vazio")

        if not repositorio.usuario_e_membro_ou_gerente(conn, projeto_id, usuario_id):
            raise HTTPException(status_code=403, detail="Você não tem permissão para comentar neste projeto")

        anexo_nome = anexo_caminho = anexo_tamanho = None
        if arquivo is not None:
            PASTA_UPLOADS_HISTORICO.mkdir(parents=True, exist_ok=True)
            nome_no_disco = f"{uuid.uuid4().hex}_{arquivo.filename}"
            caminho = PASTA_UPLOADS_HISTORICO / nome_no_disco
            conteudo = await arquivo.read()
            caminho.write_bytes(conteudo)
            anexo_nome, anexo_caminho, anexo_tamanho = arquivo.filename, str(caminho), len(conteudo)

        novo = repositorio.criar_comentario(
            conn, projeto_id, usuario_id, mensagem.strip(), anexo_nome, anexo_caminho, anexo_tamanho
        )
        return {"id": novo["id"], "criado_em": novo["criado_em"], "anexo_nome": anexo_nome, "anexo_tamanho": anexo_tamanho}
    finally:
        conn.close()


@app.post("/projetos/{projeto_id}/comentarios/{comentario_id}/resposta")
async def enviar_resposta(
    projeto_id: int,
    comentario_id: int,
    usuario_id: int = Form(...),
    mensagem: str = Form(...),
    arquivo: Optional[UploadFile] = File(None),
):
    conn = conectar()
    try:
        projeto = repositorio.buscar_projeto(conn, projeto_id)
        if projeto is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")

        if not mensagem.strip():
            raise HTTPException(status_code=400, detail="Resposta não pode ser vazia")

        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if usuario is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")

        eh_criador = usuario_id == projeto["solicitante_id"]
        eh_gerente = usuario["cargo"] == "GERENTE"
        if not (eh_criador or eh_gerente):
            raise HTTPException(status_code=403, detail="Só o criador do projeto ou um gerente pode responder")

        comentario = repositorio.buscar_item_historico(conn, comentario_id)
        if comentario is None or comentario["projeto_id"] != projeto_id:
            raise HTTPException(status_code=404, detail="Comentário não encontrado")
        if comentario["tipo"] != "comentario":
            raise HTTPException(status_code=400, detail="Só é possível responder a comentários")

        anexo_nome = anexo_caminho = anexo_tamanho = None
        if arquivo is not None:
            PASTA_UPLOADS_HISTORICO.mkdir(parents=True, exist_ok=True)
            nome_no_disco = f"{uuid.uuid4().hex}_{arquivo.filename}"
            caminho = PASTA_UPLOADS_HISTORICO / nome_no_disco
            conteudo = await arquivo.read()
            caminho.write_bytes(conteudo)
            anexo_nome, anexo_caminho, anexo_tamanho = arquivo.filename, str(caminho), len(conteudo)

        nova = repositorio.criar_resposta(
            conn, projeto_id, usuario_id, comentario_id, mensagem.strip(), anexo_nome, anexo_caminho, anexo_tamanho
        )
        return {"id": nova["id"], "criado_em": nova["criado_em"], "anexo_nome": anexo_nome, "anexo_tamanho": anexo_tamanho}
    finally:
        conn.close()


@app.delete("/projetos/{projeto_id}/historico/{item_id}")
async def excluir_comentario_ou_resposta(projeto_id: int, item_id: int, usuario_id: int = Query(...)):
    conn = conectar()
    try:
        if repositorio.buscar_projeto(conn, projeto_id) is None:
            raise HTTPException(status_code=404, detail="Projeto não encontrado")

        item = repositorio.buscar_item_historico(conn, item_id)
        if item is None or item["projeto_id"] != projeto_id:
            raise HTTPException(status_code=404, detail="Item não encontrado")
        if item["tipo"] not in ("comentario", "resposta"):
            raise HTTPException(status_code=400, detail="Este item não pode ser excluído")

        usuario = repositorio.buscar_usuario_por_id(conn, usuario_id)
        if usuario is None:
            raise HTTPException(status_code=404, detail="Usuário não encontrado")

        eh_dono = item["usuario_id"] == usuario_id
        eh_gerente = usuario["cargo"] == "GERENTE"

        if not (eh_dono or eh_gerente):
            raise HTTPException(status_code=403, detail="Você não tem permissão para excluir este item")

        removido_id = repositorio.excluir_item_historico(conn, projeto_id, item_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Item não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()

@app.get("/projetos/{projeto_id}/historico/{item_id}/anexo")
def baixar_anexo_historico(projeto_id: int, item_id: int):
    conn = conectar()
    try:
        item = repositorio.buscar_item_historico(conn, item_id)
        if item is None or item["projeto_id"] != projeto_id or not item.get("anexo_caminho"):
            raise HTTPException(status_code=404, detail="Anexo não encontrado")
        return FileResponse(item["anexo_caminho"], filename=item["anexo_nome"])
    finally:
        conn.close()


# --- Dashboard (somente GERENTE) --------------------------------------------

@app.get("/dashboard")
def obter_dashboard(usuario_id: int = Query(...)):
    """Indicadores agregados de editais, triagem e projetos para a diretoria."""
    conn = conectar()
    try:
        exigir_gerente(conn, usuario_id)
        return repositorio.dados_dashboard(conn)
    finally:
        conn.close()


# --- Notificações ------------------------------------------

@app.get("/usuarios/{usuario_id}/notificacoes")
def listar_notificacoes(usuario_id: int):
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
def marcar_notificacao_lida(notificacao_id: int, usuario_id: int = Query(...)):
    conn = conectar()
    try:
        atualizado_id = repositorio.marcar_notificacao_lida(conn, notificacao_id, usuario_id)
        if atualizado_id is None:
            raise HTTPException(status_code=404, detail="Notificação não encontrada")
        return {"id": atualizado_id, "lida": True}
    finally:
        conn.close()