"""Envio de e-mails da API (por enquanto, só a senha de pesquisadores externos).

Configuração no .env (ver config.py): SMTP_HOST, SMTP_PORTA, SMTP_USUARIO,
SMTP_SENHA, SMTP_SSL e SMTP_REMETENTE. Em desenvolvimento, EMAIL_CONSOLE=true
escreve o e-mail no log em vez de enviá-lo.
"""
import smtplib
import ssl
from email.message import EmailMessage

import config


class EmailNaoConfigurado(Exception):
    pass


def email_disponivel() -> bool:
    return bool(config.SMTP_HOST and config.SMTP_REMETENTE) or config.EMAIL_CONSOLE


def enviar_email(destinatario: str, assunto: str, texto: str):
    """Envia um e-mail de texto simples. Levanta EmailNaoConfigurado ou o erro do SMTP."""
    if not (config.SMTP_HOST and config.SMTP_REMETENTE):
        if config.EMAIL_CONSOLE:
            print(
                "\n===== E-MAIL (EMAIL_CONSOLE=true, não enviado) =====\n"
                f"Para: {destinatario}\nAssunto: {assunto}\n\n{texto}\n"
                "====================================================\n"
            )
            return
        raise EmailNaoConfigurado("Envio de e-mail não configurado (defina SMTP_HOST e SMTP_REMETENTE).")

    msg = EmailMessage()
    msg["From"] = config.SMTP_REMETENTE
    msg["To"] = destinatario
    msg["Subject"] = assunto
    msg.set_content(texto)

    contexto = ssl.create_default_context()
    if config.SMTP_SSL:
        servidor = smtplib.SMTP_SSL(config.SMTP_HOST, config.SMTP_PORTA, context=contexto, timeout=20)
    else:
        servidor = smtplib.SMTP(config.SMTP_HOST, config.SMTP_PORTA, timeout=20)
    with servidor:
        if not config.SMTP_SSL:
            servidor.starttls(context=contexto)
        if config.SMTP_USUARIO:
            servidor.login(config.SMTP_USUARIO, config.SMTP_SENHA)
        servidor.send_message(msg)
