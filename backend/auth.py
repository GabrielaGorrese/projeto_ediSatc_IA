import hashlib
import re
import secrets


def gerar_hash(senha):
    sal = secrets.token_hex(
        16)
    embaralhada = hashlib.pbkdf2_hmac(
        "sha256", senha.encode(), sal.encode(), 100_000
    ).hex()
    return f"{sal}${embaralhada}"


def verificar_senha(senha_digitada, hash_salvo):
    sal, embaralhada_salva = hash_salvo.split("$")
    embaralhada_agora = hashlib.pbkdf2_hmac(
        "sha256", senha_digitada.encode(), sal.encode(), 100_000
    ).hex()
    return secrets.compare_digest(embaralhada_agora, embaralhada_salva)


# --- Tokens de sessão ---------------------------------------------------------
# O token vai para o navegador; o banco guarda só o hash (ver banco/sessoes.sql).

def gerar_token():
    return secrets.token_urlsafe(32)


def hash_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


# --- Regras de cadastro ---------------------------------------------------------

SENHA_TAMANHO_MINIMO = 8
SENHA_TAMANHO_MAXIMO = 128
REGRA_SENHA = (
    f"A senha deve ter pelo menos {SENHA_TAMANHO_MINIMO} caracteres, "
    "com pelo menos uma letra e um número."
)


def validar_senha(senha: str) -> str:
    """Levanta ValueError (mensagem para o usuário) se a senha for fraca."""
    if (
        len(senha) < SENHA_TAMANHO_MINIMO
        or len(senha) > SENHA_TAMANHO_MAXIMO
        or not re.search(r"[A-Za-zÀ-ÿ]", senha)
        or not re.search(r"\d", senha)
    ):
        raise ValueError(REGRA_SENHA)
    return senha


# Senha provisória (pesquisadores externos): sem caracteres fáceis de confundir
# (0/O, 1/l/I) e sempre com letra e número, para passar em validar_senha.
_LETRAS_SENHA = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"
_DIGITOS_SENHA = "23456789"


def gerar_senha_aleatoria(tamanho: int = 12) -> str:
    alfabeto = _LETRAS_SENHA + _DIGITOS_SENHA
    while True:
        senha = "".join(secrets.choice(alfabeto) for _ in range(tamanho))
        if any(c in _LETRAS_SENHA for c in senha) and any(c in _DIGITOS_SENHA for c in senha):
            return senha


# Formato prático: algo@dominio.tld, sem espaços e com um único "@".
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")


def normalizar_email(email: str) -> str:
    """Tira espaços, passa para minúsculas e confere o formato (ValueError se inválido)."""
    email = (email or "").strip().lower()
    if len(email) > 255 or not _EMAIL_RE.match(email):
        raise ValueError("Informe um e-mail válido.")
    return email
