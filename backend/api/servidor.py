# API web que lê os editais do banco e entrega em JSON para o front-end.
from fastapi import FastAPI, HTTPException, BackgroundTasks, Query, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
from pathlib import Path
from decimal import Decimal
import uuid
from banco.conexao import conectar
from banco import repositorio
from pipeline import executar_pipeline
from auth import gerar_hash, verificar_senha
from datetime import date

PASTA_UPLOADS = Path(__file__).parent / "uploads" / "projetos"
PASTA_UPLOADS_PERFIL = Path(__file__).parent / "uploads" / "perfil"
PASTA_UPLOADS_HISTORICO = Path(__file__).parent / "uploads" / "historico"

app = FastAPI(title="API Editais PD&I")

# Libera o front-end a chamar a API (CORS). Em produção, restrinja os domínios.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"]
)

class EditalAtualizar(BaseModel):
    isarquivado: Optional[bool] = None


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


@app.get("/editais/{edital_id}")
def detalhar_edital(edital_id: int):
    """Mostra um edital específico."""
    conn = conectar()
    try:
        edital = repositorio.buscar_edital(conn, edital_id)
        if edital is None:
            raise HTTPException(
                status_code=404, detail="Edital não encontrado")
        return edital
    finally:
        conn.close()

@app.patch("/editais/{edital_id}")
def atualizar_edital(edital_id: int, edital: EditalAtualizar):
    conn = conectar()
    try:
        if repositorio.buscar_edital(conn, edital_id) is None:
            raise HTTPException(status_code=404, detail="Edital não encontrado")
        atualizado_id = repositorio.atualizar_edital(
            conn, edital_id, edital.model_dump(exclude_unset=True))
        return repositorio.buscar_edital(conn, atualizado_id)
    finally:
        conn.close()

@app.delete("/editais/{edital_id}")
def deletar_edital(edital_id: int):
    conn = conectar()
    try:
        removido_id = repositorio.deletar_edital(conn, edital_id)
        if removido_id is None:
            raise HTTPException(status_code=404, detail="Edital não encontrado")
        return {"id": removido_id, "removido": True}
    finally:
        conn.close()



@app.post("/pipeline/executar")
def rodar_pipeline(tarefas: BackgroundTasks, fonte: List[str] = Query(default=[])):
    """Dispara o scraping+resumo+banco em segundo plano para as fontes escolhidas.
    Aceita um ou mais ?fonte=... (FAPESC, FINEP, CNPQ, CAPES). Sem fonte, usa FAPESC.
    """
    tarefas.add_task(executar_pipeline, fonte)
    return {"mensagem": "Pipeline iniciado em segundo plano. Recarregue em alguns minutos."}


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


class ProjetoAtualizar(BaseModel):
    nome: Optional[str] = None
    descricao: Optional[str] = None
    solicitante: Optional[str] = None
    coordenador: Optional[str] = None
    valor: Optional[Decimal] = None
    previsao_inicio: Optional[date] = None
    previsao_termino: Optional[date] = None
    status: Optional[str] = None
    usuario_id: Optional[int] = None


class MembroCriar(BaseModel):
    usuario_id: int


@app.post("/projetos")
def criar_projeto(projeto: ProjetoCriar):
    conn = conectar()
    try:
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


# --- Notificações ------------------------------------------

@app.get("/usuarios/{usuario_id}/notificacoes")
def listar_notificacoes(usuario_id: int):
    conn = conectar()
    try:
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