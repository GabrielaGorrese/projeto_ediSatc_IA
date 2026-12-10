# Webscraping das agências de fomento.
#
# FAPESC, FINEP e CNPq estão ligadas ao pipeline (pipeline.FONTES) e devolvem o
# mesmo relatório: {"fonte", "editais", "paginas", "vencidos", "falhas", "avisos"}.
# A função da CAPES fica aqui como ponto de partida, mas ainda usa o formato
# antigo de retorno e não foi validada contra o site atual.
#
# Sempre que o site oferece os dados prontos (API ou HTML estático), a coleta usa
# requests, que é rápido e não depende do Chrome. O Selenium fica só para o que
# o site monta por JavaScript sem API pública (os documentos da FINEP).

from datetime import date, datetime
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

import re

import requests
from bs4 import BeautifulSoup
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.common.exceptions import WebDriverException
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import TimeoutException, StaleElementReferenceException


def conectarWebDriver():
    service = Service()
    options = Options()
    # torna a página invisível. para ver o scraping em ação, basta comentar essa linha
    options.add_argument("--headless")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    driver = webdriver.Chrome(service=service, options=options)
    return driver


# ---------------------------------------------------------------------------
# Comum
# ---------------------------------------------------------------------------

_CABECALHOS = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) WebNIT-SATC"}
_TIMEOUT = 60
_FUSO = ZoneInfo("America/Sao_Paulo")
_RE_DATA = re.compile(r"\b\d{2}/\d{2}/\d{4}\b")
_RE_ERRATA = re.compile(r"retifica|rratifica|errata", re.IGNORECASE)
_RE_CODIGO = re.compile(r"\b(\d{1,3}/\d{4})\b")


class ColetaFalhou(Exception):
    """A coleta não pôde nem começar (site fora do ar, Chrome não abriu...)."""


def _get(url, **params):
    resposta = requests.get(url, params=params or None, headers=_CABECALHOS, timeout=_TIMEOUT)
    resposta.raise_for_status()
    return resposta


def _html(url, **params):
    return BeautifulSoup(_get(url, **params).text, "html.parser")


def _texto_html(html):
    return BeautifulSoup(html or "", "html.parser").get_text(" ", strip=True)


def _vencido(prazo_final):
    return prazo_final != "--" and datetime.strptime(prazo_final, "%d/%m/%Y").date() < date.today()


def _codigo(titulo):
    achado = _RE_CODIGO.search(titulo)
    return achado.group(1) if achado else None


def _relatorio(fonte):
    return {"fonte": fonte, "editais": [], "paginas": 0, "vencidos": 0, "falhas": [], "avisos": []}


# ---------------------------------------------------------------------------
# FAPESC
#
# O site é WordPress. As chamadas abertas são os posts da categoria
# "chamadas-abertas", que a API REST do WordPress (/wp-json) entrega com o
# conteúdo completo numa única requisição. Se a API sair do ar, a coleta lê a
# página da categoria e cada post em HTML (mesmo conteúdo, mais requisições).
# ---------------------------------------------------------------------------

SITE_FAPESC = "https://fapesc.sc.gov.br"
CATEGORIA_FAPESC = "chamadas-abertas"
URL_FAPESC = f"{SITE_FAPESC}/category/{CATEGORIA_FAPESC}/"
_RE_FLUXO_CONTINUO = re.compile(r"fluxo\s+cont[ií]nuo", re.IGNORECASE)
_RE_NAO_E_EDITAL_FAPESC = re.compile(r"resultado|formul[aá]rio|manual|passo a passo|anexo", re.IGNORECASE)


def _posts_fapesc_api():
    """[(titulo, url, html do conteúdo)] pela API do WordPress."""
    api = f"{SITE_FAPESC}/wp-json/wp/v2"
    categorias = _get(f"{api}/categories", slug=CATEGORIA_FAPESC, _fields="id").json()
    if not categorias:
        raise ValueError(f"categoria '{CATEGORIA_FAPESC}' não encontrada na API")
    posts, pagina = [], 1
    while True:
        resposta = _get(
            f"{api}/posts", categories=categorias[0]["id"], per_page=100, page=pagina,
            _fields="link,title,content",
        )
        posts += [
            (_texto_html(p["title"]["rendered"]), p["link"], p["content"]["rendered"])
            for p in resposta.json()
        ]
        if pagina >= int(resposta.headers.get("X-WP-TotalPages", 1)):
            return posts
        pagina += 1


def _posts_fapesc_html():
    """Mesmo resultado de _posts_fapesc_api, lendo as páginas do site."""
    sopa = _html(URL_FAPESC)
    urls = []
    for a in sopa.select("main article h2 a[href], main article h3 a[href]"):
        if a["href"] not in urls:
            urls.append(a["href"])
    posts = []
    for url in urls:
        pagina = _html(url)
        conteudo = pagina.select_one("main .entry-content") or pagina.find("main") or pagina
        h1 = pagina.find("h1")
        posts.append((h1.get_text(" ", strip=True) if h1 else "", url, str(conteudo)))
    return posts


def _ler_post_fapesc(titulo, url, html):
    """Extrai os dados de uma chamada da FAPESC. Devolve (dados, avisos).
    Levanta ValueError com a explicação se faltar algo essencial."""
    if not titulo:
        raise ValueError("título do edital não encontrado")
    avisos = []
    sopa = BeautifulSoup(html, "html.parser")

    # prazos: o parágrafo "Prazo para submissão: ..." (só dentro do conteúdo do
    # post, para não pegar datas de resultados, menus ou rodapé)
    prazo_inicial, prazo_final = "--", "--"
    paragrafo = next(
        (el for el in sopa.find_all(["p", "li", "h3", "h4", "strong"])
         if "prazo" in el.get_text(" ", strip=True).lower()),
        None,
    )
    datas = _RE_DATA.findall(paragrafo.get_text(" ", strip=True)) if paragrafo else []
    if len(datas) >= 2:
        prazo_inicial, prazo_final = datas[0], datas[1]
    elif len(datas) == 1:
        prazo_final = datas[0]
    elif not _RE_FLUXO_CONTINUO.search(sopa.get_text(" ", strip=True) + " " + titulo):
        avisos.append("prazo de submissão não encontrado na página")

    # PDF do edital: botão "EDITAL COMPLETO" ou o primeiro PDF com "edital" no texto
    links = [(a.get_text(" ", strip=True), urljoin(url, a["href"])) for a in sopa.find_all("a", href=True)]
    link_edital = next((href for txt, href in links if "edital completo" in txt.lower()), None)
    if not link_edital:
        link_edital = next(
            (href for txt, href in links
             if ".pdf" in href.lower() and "edital" in (txt + " " + href).lower()
             and not _RE_ERRATA.search(txt) and not _RE_NAO_E_EDITAL_FAPESC.search(txt)),
            None,
        )
        if link_edital:
            avisos.append("PDF localizado por seletor alternativo (botão 'EDITAL COMPLETO' não encontrado)")
    if not link_edital:
        raise ValueError("link do PDF do edital não encontrado")

    erratas = []
    for txt, href in links:
        if href != link_edital and _RE_ERRATA.search(txt) and href not in (e["link"] for e in erratas):
            erratas.append({"titulo": txt, "link": href})

    return {
        "titulo": titulo,
        "organizacao": "FAPESC",
        "prazo_inicial": prazo_inicial,
        "prazo_final": prazo_final,
        "pagina_link": url,
        "edital_link": link_edital,
        "codigo": _codigo(titulo),
        "erratas": erratas,
    }, avisos


def scrapingFAPESC(editaisCadastrados=None):
    """Coleta os editais abertos da FAPESC.

    Não decide o que é novo (isso é feito pelo pipeline, com o banco): devolve tudo
    o que está aberto, com um relatório do que não pôde ser lido, para o pipeline
    alertar o gerente se o site mudar. Levanta ColetaFalhou se nada puder ser lido.
    """
    print("\n--------------------\nConexão: Site FAPESC\n--------------------\n")
    relatorio = _relatorio("FAPESC")
    try:
        posts = _posts_fapesc_api()
    except (requests.RequestException, ValueError, KeyError) as e:
        print(f"API do WordPress indisponível ({e}); lendo as páginas do site...")
        relatorio["avisos"].append(f"{SITE_FAPESC}/wp-json: API indisponível, chamadas lidas pelas páginas do site")
        try:
            posts = _posts_fapesc_html()
        except requests.RequestException as e2:
            raise ColetaFalhou(f"Não foi possível abrir {URL_FAPESC}: {e2}") from e2
    relatorio["paginas"] = len(posts)

    for i, post in enumerate(posts, start=1):
        url = post[1]
        print(f"\n | [{i}/{len(posts)}] {post[0][:70]}")
        try:
            dados, avisos = _ler_post_fapesc(*post)
        except ValueError as e:
            print(f"Erro ao ler a chamada: {e}")
            relatorio["falhas"].append({"pagina": url, "erro": str(e)})
            continue
        relatorio["avisos"] += [f"{url}: {a}" for a in avisos]

        if _vencido(dados["prazo_final"]):
            print(" Edital vencido! Avançando...")
            relatorio["vencidos"] += 1
            continue

        print("Edital lido com sucesso!")
        relatorio["editais"].append(dados)

    print("\nColeta de editais FAPESC concluída!")
    return relatorio


# ---------------------------------------------------------------------------
# FINEP
#
# As chamadas públicas são um objeto do Liferay com API pública
# (/o/c/chamadapublicas): a lista já vem filtrada (situação "aberta", "não
# reembolsável") com título, publicação e prazo, sem abrir o navegador. Só a
# tabela de documentos de cada chamada (PDF do edital e retificações) exige
# token na API; ela é lida no Chrome, que só é aberto para as chamadas dentro
# do prazo.
# ---------------------------------------------------------------------------

SITE_FINEP = "https://www.finep.gov.br"
URL_FINEP = f"{SITE_FINEP}/o/c/chamadapublicas"
FILTRO_FINEP = "situacao eq 'aberta' and tipoDeOportunidade eq 'naoReembolsavel'"
_PAGINA_CHAMADA_FINEP = SITE_FINEP + "/e/chamada-publica/222684/{id}"


def _listar_chamadas_finep():
    chamadas, pagina = [], 1
    while True:
        dados = _get(
            URL_FINEP, filter=FILTRO_FINEP, pageSize=200, page=pagina,
            fields="id,titulo,dataDePublicacao,prazoProposto",
        ).json()
        chamadas += dados["items"]
        if pagina >= (dados.get("lastPage") or 1):
            return chamadas
        pagina += 1


def _data_finep(valor, fuso=True):
    """ISO da API -> dd/mm/aaaa. O prazo tem hora (em UTC): converte para o
    horário de Brasília. A publicação é só data: usa o dia como está."""
    if not valor:
        return "--"
    instante = datetime.fromisoformat(valor.replace("Z", "+00:00"))
    return (instante.astimezone(_FUSO) if fuso else instante).strftime("%d/%m/%Y")


def _documentos_finep(driver, url):
    """Linhas da tabela "Lista de Documentos": [(nome, link do PDF)]. A tabela é
    preenchida por JavaScript depois que a página abre."""
    driver.get(url)
    try:
        WebDriverWait(driver, 30).until(
            lambda d: "carregando" not in (d.find_element(By.ID, "documentos-body").text or "").lower()
        )
    except TimeoutException:
        raise ValueError("a lista de documentos não terminou de carregar")
    for tentativa in range(3):
        try:
            documentos = []
            for linha in driver.find_elements(By.CSS_SELECTOR, "#documentos-body tr"):
                celulas = linha.find_elements(By.TAG_NAME, "td")
                if len(celulas) < 3:
                    continue
                nome = celulas[1].text.strip()
                pdfs = [
                    a.get_attribute("href") for a in celulas[2].find_elements(By.TAG_NAME, "a")
                    if ".pdf" in (a.get_attribute("href") or "").lower()
                ]
                if nome and pdfs:
                    documentos.append((nome, pdfs[0]))
            return documentos
        except StaleElementReferenceException:
            if tentativa == 2:
                raise ValueError("a página mudou durante a leitura (tente de novo)")


def _ler_chamada_finep(driver, chamada, prazo_final):
    url = _PAGINA_CHAMADA_FINEP.format(id=chamada["id"])
    avisos = []
    titulo = (chamada.get("titulo") or "").strip()
    if not titulo:
        raise ValueError("título da chamada não encontrado")

    documentos = _documentos_finep(driver, url)
    sem_errata = [(nome, link) for nome, link in documentos if not _RE_ERRATA.search(nome)]
    # o documento chamado só "Edital"; senão, o primeiro que começa com "Edital"
    link_edital = next((link for nome, link in sem_errata if nome.lower() == "edital"), None)
    if not link_edital:
        link_edital = next((link for nome, link in sem_errata if nome.lower().startswith("edital")), None)
        if link_edital:
            avisos.append("PDF localizado por seletor alternativo (documento 'Edital' não encontrado)")
    if not link_edital:
        raise ValueError("link do PDF do edital não encontrado na lista de documentos")

    erratas = [
        {"titulo": nome, "link": link}
        for nome, link in documentos
        if link != link_edital and _RE_ERRATA.search(nome)
    ]
    return {
        "titulo": titulo,
        "organizacao": "FINEP",
        "prazo_inicial": _data_finep(chamada.get("dataDePublicacao"), fuso=False),
        "prazo_final": prazo_final,
        "pagina_link": url,
        "edital_link": link_edital,
        "codigo": _codigo(titulo),
        "erratas": erratas,
    }, avisos


def scrapingFINEP(editaisCadastrados=None):
    """Coleta as chamadas públicas abertas e não reembolsáveis da FINEP.

    Mesmo contrato de scrapingFAPESC. Levanta ColetaFalhou se a lista não abrir.
    """
    print("\n-------------------\nConexão: Site FINEP\n-------------------\n")
    relatorio = _relatorio("FINEP")
    try:
        chamadas = _listar_chamadas_finep()
    except (requests.RequestException, ValueError, KeyError) as e:
        raise ColetaFalhou(f"Não foi possível consultar as chamadas em {URL_FINEP}: {e}") from e
    relatorio["paginas"] = len(chamadas)

    # o filtro "aberta" do site também traz chamadas antigas, sem prazo nenhum
    no_prazo = []
    for chamada in chamadas:
        prazo_final = _data_finep(chamada.get("prazoProposto"))
        if prazo_final == "--" or _vencido(prazo_final):
            relatorio["vencidos"] += 1
        else:
            no_prazo.append((chamada, prazo_final))
    print(f"{len(chamadas)} chamadas abertas; {len(no_prazo)} dentro do prazo.")

    driver = None
    try:
        for i, (chamada, prazo_final) in enumerate(no_prazo, start=1):
            url = _PAGINA_CHAMADA_FINEP.format(id=chamada["id"])
            print(f"\n | [{i}/{len(no_prazo)}] {(chamada.get('titulo') or '')[:70]}")
            try:
                if driver is None:
                    driver = conectarWebDriver()
                    driver.set_page_load_timeout(60)
                dados, avisos = _ler_chamada_finep(driver, chamada, prazo_final)
            except (ValueError, WebDriverException) as e:
                motivo = str(e) if isinstance(e, ValueError) else (e.msg or str(e))
                print(f"Erro ao ler a página: {motivo}")
                relatorio["falhas"].append({"pagina": url, "erro": motivo})
                continue
            relatorio["avisos"] += [f"{url}: {a}" for a in avisos]
            print("Chamada lida com sucesso!")
            relatorio["editais"].append(dados)
    finally:
        if driver is not None:
            driver.quit()

    print("\nColeta de editais FINEP concluída!")
    return relatorio


# ---------------------------------------------------------------------------
# CNPq
#
# As chamadas do CNPq ficam no portal gov.br (Plone), em HTML estático: basta
# requests + BeautifulSoup, sem abrir o Chrome. A API JSON do portal
# (plone.restapi) é fechada para acesso anônimo.
#   * listagem: cada chamada é um "div.item" com "h2.headline a.summary"
#   * página da chamada: "Inscrições: dd/mm/aaaa a dd/mm/aaaa", o PDF ("Chamada"),
#     FAQ, anexos e as retificações publicadas.

URL_CNPQ = "https://www.gov.br/cnpq/pt-br/chamadas/abertas-para-submissao"
_MAX_PAGINAS_CNPQ = 10  # páginas da listagem (o Plone pagina com ?b_start=)
_RE_INSCRICOES = re.compile(
    r"inscri[çc][õo]es\s*:?\s*(\d{2}/\d{2}/\d{4})(?:\s*(?:a|até|-|–)\s*(\d{2}/\d{2}/\d{4}))?",
    re.IGNORECASE,
)
_RE_NAO_E_EDITAL = re.compile(r"faq|anexo|resultado|perguntas", re.IGNORECASE)


def _listar_chamadas_cnpq():
    """URLs das páginas das chamadas abertas (seguindo a paginação, se houver)."""
    urls = []
    for pagina in range(_MAX_PAGINAS_CNPQ):
        sopa = _html(f"{URL_CNPQ}?b_start:int={pagina * 20}" if pagina else URL_CNPQ)
        conteudo = sopa.find(id="content") or sopa
        novos = [
            a["href"] for a in conteudo.select("div.item .headline a[href]")
            if a["href"] not in urls
        ]
        if not novos:
            break
        urls += novos
        if not conteudo.select_one(".listingBar a.next, .pagination a.next, a[rel=next]"):
            break
    return urls


def _ler_pagina_cnpq(url):
    """Lê a página de uma chamada do CNPq. Devolve (dados, avisos).
    Levanta ValueError com a explicação se faltar algo essencial."""
    avisos = []
    sopa = _html(url)
    conteudo = sopa.find(id="content") or sopa

    titulo_el = conteudo.find("h1")
    titulo = titulo_el.get_text(" ", strip=True) if titulo_el else ""
    if not titulo:
        meta = sopa.find("meta", property="og:title")
        titulo = (meta.get("content") or "").strip() if meta else ""
        if titulo:
            avisos.append("título lido do cabeçalho da página (sem <h1>)")
    if not titulo:
        raise ValueError("título da chamada não encontrado")

    # prazos: "Inscrições: 26/10/2026 a 15/01/2027"
    texto = conteudo.get_text(" ", strip=True)
    prazo_inicial, prazo_final = "--", "--"
    achado = _RE_INSCRICOES.search(texto)
    if achado:
        if achado.group(2):
            prazo_inicial, prazo_final = achado.group(1), achado.group(2)
        else:
            prazo_final = achado.group(1)
    else:
        avisos.append("prazo de inscrição não encontrado na página")

    # documentos: o PDF da chamada e as retificações
    links = []
    for a in conteudo.find_all("a", href=True):
        href = urljoin(url, a["href"])
        if "gov.br/cnpq" in href and href != url and not href.startswith(url + "#"):
            links.append((a.get_text(" ", strip=True), href))

    link_edital = next(
        (href for txt, href in links if txt.lower() in ("chamada", "chamada pública", "edital")),
        None,
    )
    if not link_edital:
        candidatos = [
            href for txt, href in links
            if href.lower().endswith(".pdf") and re.search(r"chamada|edital", txt + " " + href, re.IGNORECASE)
            and not _RE_ERRATA.search(txt) and not _RE_NAO_E_EDITAL.search(txt + " " + href.rsplit("/", 1)[-1])
        ]
        link_edital = candidatos[0] if candidatos else None
        if link_edital:
            avisos.append("PDF localizado por seletor alternativo (link 'Chamada' não encontrado)")
    if not link_edital:
        raise ValueError("link do PDF da chamada não encontrado")

    erratas = []
    for txt, href in links:
        if href != link_edital and _RE_ERRATA.search(txt) and href not in (e["link"] for e in erratas):
            erratas.append({"titulo": txt, "link": href})

    return {
        "titulo": titulo,
        "organizacao": "CNPq",
        "prazo_inicial": prazo_inicial,
        "prazo_final": prazo_final,
        "pagina_link": url,
        "edital_link": link_edital,
        "codigo": _codigo(titulo),
        "erratas": erratas,
    }, avisos


def scrapingCNPQ(editaisCadastrados=None):
    """Coleta as chamadas abertas para submissão do CNPq.

    Mesmo contrato de scrapingFAPESC: devolve {"fonte", "editais", "paginas",
    "vencidos", "falhas", "avisos"} e levanta ColetaFalhou se nem a lista abrir.
    """
    print("\n-------------------\nConexão: Site CNPq\n-------------------\n")
    relatorio = _relatorio("CNPq")
    try:
        urls = _listar_chamadas_cnpq()
    except requests.RequestException as e:
        raise ColetaFalhou(f"Não foi possível abrir {URL_CNPQ}: {e}") from e
    relatorio["paginas"] = len(urls)

    for i, url in enumerate(urls, start=1):
        print(f"\n | [{i}/{len(urls)}] Acessando chamada [{url[-70:]}]...")
        try:
            dados, avisos = _ler_pagina_cnpq(url)
        except (ValueError, requests.RequestException) as e:
            print(f"Erro ao ler a página: {e}")
            relatorio["falhas"].append({"pagina": url, "erro": str(e)})
            continue
        relatorio["avisos"] += [f"{url}: {a}" for a in avisos]

        if _vencido(dados["prazo_final"]):
            print(" Chamada encerrada! Avançando...")
            relatorio["vencidos"] += 1
            continue

        print("Chamada lida com sucesso!")
        relatorio["editais"].append(dados)

    print("\nColeta de chamadas CNPq concluída!")
    return relatorio


def scrapingCAPES(editaisCadastrados):
    driver = None
    try:
        print(" \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n")
        print("\n-------------------\nConexão: Site CAPES\n-------------------\n")

        print("Carregando...")

        resultadosCAPES = []
        erratasCAPES = []
        urls = []

        driver = conectarWebDriver()
        driver.set_page_load_timeout(20)
        driver.get(
            "https://www.gov.br/capes/pt-br/assuntos/editais-e-resultados-capes")
        driver.implicitly_wait(5)

        div = WebDriverWait(driver, 10).until(
            EC.presence_of_element_located(
                (By.CSS_SELECTOR, "div.cover-richtext-tile.tile-content")
            )
        )

        chamadas = div.find_elements(By.TAG_NAME, "a")

        # coleta dados dos editais
        for chamada in chamadas:
            try:
                url = chamada.get_attribute("href")
                urls.append(url)

            except Exception as e:
                continue

        # acessa editais para coletar dados
        for i, url in enumerate(urls, start=1):
            print(f"\n[{i}/{len(urls)}] Acessando edital [{url[60:]}]...")

            pularURL = False

            try:
                driver.get(url)

                try:
                    linkEdital = driver.find_element(
                        By.XPATH,
                        "//tbody//a[starts-with(normalize-space(text()), 'Edital')]"
                    ).get_attribute("href")
                except:
                    linkEdital = None

                if linkEdital is None:
                    print("Nenhum link da CAPES encontrado na tabela.")

                titulo = driver.find_element(
                    By.CSS_SELECTOR, "h1.documentFirstHeading").text

                for edital in editaisCadastrados:
                    # busca duplicatas
                    if edital["editalLink"] == linkEdital and edital["titulo"] == titulo:
                        print(f"Edital já cadastrado! Avançando...")
                        pularURL = True
                        break
                    # busca erratas
                    elif edital["editalLink"] != linkEdital and edital["titulo"] == titulo:
                        print(f"Errata encontrada! Anotando...")
                        errata = {
                            "link": linkEdital,
                            "titulo": titulo,
                            "linha": edital['linha']
                        }
                        erratasCAPES.append(errata)
                        continue

                if pularURL == True:
                    continue

                organizacao = "CAPES"

                # prazos
                # parent-fieldname-text
                '''li_data_limite = WebDriverWait(driver, 10).until(
                    EC.presence_of_element_located((
                        By.XPATH,
                        "//div[@id='parent-fieldname-text']//li[starts-with(normalize-space(), 'Data limite para submissão')]"
                    ))
                ).text

                print(li_data_limite)'''

                prazoInicial = '--'
                prazoFinal = '--'

                resultado = {
                    "titulo": titulo,
                    "organizacao": organizacao,
                    "prazo_inicial": prazoInicial,
                    "prazo_final": prazoFinal,
                    "pagina_link": url,
                    "edital_link": linkEdital
                }

                print("Edital encontrado com sucesso!")
                resultadosCAPES.append(resultado)

            except Exception as e:
                print(f"Erro ao acessar. {e}")
                continue

        print("\n✅ | Coleta de editais CAPES concluída com sucesso!")
        return resultadosCAPES, erratasCAPES

    except WebDriverException as e:
        print("Erro ao acessar site CAPES.")
        return [], []

    finally:
        if driver is not None:
            driver.quit()
