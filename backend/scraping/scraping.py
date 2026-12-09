# Webscraping das agências de fomento.
#
# FAPESC e FINEP estão ligadas ao pipeline (pipeline.FONTES). As funções de
# CNPq e CAPES ficam aqui como ponto de partida, mas ainda usam o formato antigo
# de retorno e não foram validadas contra os sites atuais.

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.common.exceptions import WebDriverException
from selenium.webdriver.support import expected_conditions as EC
from selenium.common.exceptions import TimeoutException, StaleElementReferenceException

from datetime import datetime, date

import re

# configura driver selenium para chrome


def conectarWebDriver():
    service = Service()
    options = Options()
    # torna a página invisível. para ver o scraping em ação, basta comentar essa linha
    options.add_argument("--headless")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    driver = webdriver.Chrome(service=service, options=options)
    return driver

# site fapesc

URL_FAPESC = "https://fapesc.sc.gov.br/chamadas-abertas/"

# XPath "sem diferenciar maiúsculas": translate() para minúsculas (com acentos comuns)
_MINUSC = "translate({}, 'ABCDEFGHIJKLMNOPQRSTUVWXYZÇÃÁÉÍÓÚÊÔ', 'abcdefghijklmnopqrstuvwxyzçãáéíóúêô')"
_RE_DATA = re.compile(r"\b\d{2}/\d{2}/\d{4}\b")
_RE_ERRATA = re.compile(r"retifica|errata", re.IGNORECASE)


class ColetaFalhou(Exception):
    """A coleta não pôde nem começar (Chrome não abriu, site fora do ar...)."""


def _primeiro(driver, xpaths):
    """Primeiro elemento encontrado entre os XPaths (em ordem). Devolve (elemento, índice)."""
    for i, xpath in enumerate(xpaths):
        elementos = driver.find_elements(By.XPATH, xpath)
        if elementos:
            return elementos[0], i
    return None, None


def _ler_pagina_fapesc(driver, url):
    """Lê uma página de edital da FAPESC. Devolve (dados, avisos).
    Levanta ValueError com a explicação se faltar algo essencial."""
    avisos = []
    driver.get(url)

    # título
    h1, _ = _primeiro(driver, ["//h1"])
    titulo = h1.text.strip() if h1 is not None else ""
    if not titulo:
        meta = driver.find_elements(By.XPATH, "//meta[@property='og:title']")
        titulo = (meta[0].get_attribute("content") if meta else driver.title or "").split(" – ")[0].strip()
        if titulo:
            avisos.append("título lido do cabeçalho da página (sem <h1>)")
    if not titulo:
        raise ValueError("título do edital não encontrado")

    # prazos: <p> com "Prazo" (padrão do site) ou qualquer texto com "prazo"
    elemento, alternativa = _primeiro(driver, [
        "//p[contains(text(), 'Prazo')]",
        f"//*[contains({_MINUSC.format('text()')}, 'prazo') and not(self::script) and not(self::style)]",
    ])
    datas = _RE_DATA.findall(elemento.text) if elemento is not None else []
    if alternativa == 1 and datas:
        avisos.append("prazo lido por seletor alternativo")
    prazo_inicial, prazo_final = ("--", "--")
    if len(datas) == 1:
        prazo_final = datas[0]
    elif len(datas) >= 2:
        prazo_inicial, prazo_final = datas[0], datas[1]

    # PDF do edital: botão "EDITAL COMPLETO" ou o primeiro PDF com "edital" no texto
    links_pdf = driver.find_elements(By.XPATH, "//a[contains(@href, '.pdf') or contains(@href, '.PDF')]")
    pdf, alternativa = _primeiro(driver, [
        f"//a[contains({_MINUSC.format('.')}, 'edital completo')]",
    ])
    link_edital = pdf.get_attribute("href") if pdf is not None else None
    if not link_edital:
        candidatos = [
            a.get_attribute("href") for a in links_pdf
            if "edital" in (a.text or "").lower() and not _RE_ERRATA.search(a.text or "")
        ]
        link_edital = candidatos[0] if candidatos else None
        if link_edital:
            avisos.append("PDF localizado por seletor alternativo (botão 'EDITAL COMPLETO' não encontrado)")
    if not link_edital:
        raise ValueError("link do PDF do edital não encontrado")

    # erratas/retificações publicadas na página
    erratas = []
    for a in links_pdf:
        texto, href = (a.text or "").strip(), a.get_attribute("href")
        if href and href != link_edital and _RE_ERRATA.search(texto):
            erratas.append({"titulo": texto, "link": href})

    codigo = re.search(r"\d{1,3}/\d{3,4}", titulo)
    return {
        "titulo": titulo,
        "organizacao": "FAPESC",
        "prazo_inicial": prazo_inicial,
        "prazo_final": prazo_final,
        "pagina_link": url,
        "edital_link": link_edital,
        "codigo": codigo.group(0) if codigo else None,
        "erratas": erratas,
    }, avisos


def scrapingFAPESC(editaisCadastrados=None):
    """Coleta os editais abertos da FAPESC.

    Não decide o que é novo (isso é feito pelo pipeline, com o banco): devolve tudo
    o que está aberto, com um relatório do que não pôde ser lido, para o pipeline
    alertar o gerente se o site mudar.

    Devolve {"fonte", "editais", "paginas", "vencidos", "falhas", "avisos"}.
    Levanta ColetaFalhou se nem a listagem puder ser aberta.
    """
    print("\n--------------------\nConexão: Site FAPESC\n--------------------\n")
    relatorio = {"fonte": "FAPESC", "editais": [], "paginas": 0, "vencidos": 0, "falhas": [], "avisos": []}
    driver = None
    try:
        try:
            driver = conectarWebDriver()
            driver.set_page_load_timeout(60)
            driver.implicitly_wait(5)
            driver.get(URL_FAPESC)
        except WebDriverException as e:
            raise ColetaFalhou(f"Não foi possível abrir {URL_FAPESC}: {e.msg or e}") from e

        links = driver.find_elements(By.XPATH, f"//a[contains({_MINUSC.format('text()')}, 'edital')]")
        urls = []
        for link in links:
            href = link.get_attribute("href")
            if href and "fapesc.sc.gov.br" in href and not href.lower().endswith(".pdf") and href not in urls:
                urls.append(href)
        relatorio["paginas"] = len(urls)

        for i, url in enumerate(urls, start=1):
            print(f"\n | [{i}/{len(urls)}] Acessando edital [{url[:60]}]...")
            try:
                dados, avisos = _ler_pagina_fapesc(driver, url)
            except (ValueError, WebDriverException) as e:
                motivo = str(e) if isinstance(e, ValueError) else (e.msg or str(e))
                print(f"Erro ao ler a página: {motivo}")
                relatorio["falhas"].append({"pagina": url, "erro": motivo})
                continue
            relatorio["avisos"] += [f"{url}: {a}" for a in avisos]

            if dados["prazo_final"] != "--" and datetime.strptime(dados["prazo_final"], "%d/%m/%Y").date() < date.today():
                print(" Edital vencido! Avançando...")
                relatorio["vencidos"] += 1
                continue

            print("Edital lido com sucesso!")
            relatorio["editais"].append(dados)

        print("\nColeta de editais FAPESC concluída!")
        return relatorio
    finally:
        if driver is not None:
            driver.quit()

# site finep
#
# A página de oportunidades (https://www.finep.gov.br/oportunidades) é montada por
# JavaScript: o Chrome abre a lista, marca os filtros "Inscrição: Aberta" e
# "Não reembolsável" e percorre a paginação. Só os cards que levam a uma chamada
# pública (/e/chamada-publica/...) interessam; os demais são linhas de crédito e
# programas permanentes. Cada chamada tem uma página própria, com os prazos e a
# tabela de documentos (de onde sai o PDF do edital e as retificações).

URL_FINEP = "https://www.finep.gov.br/oportunidades"
FILTROS_FINEP = ("situacao-aberta", "oportunidade-naoReembolsavel")
_RE_ERRATA_FINEP = re.compile(r"retifica|rratifica|errata", re.IGNORECASE)
_MAX_PAGINAS_FINEP = 50


def _links_das_chamadas(driver):
    links = []
    for a in driver.find_elements(By.CSS_SELECTOR, "div.link-interna a[href]"):
        href = a.get_attribute("href") or ""
        if "/e/chamada-publica/" in href and href not in links:
            links.append(href.split("#")[0])
    return links


def _estado_da_lista(driver):
    """Cards visíveis + números da paginação: muda quando um filtro ou a página
    é aplicado, mesmo que os primeiros cards continuem os mesmos."""
    cards = [a.get_attribute("href") for a in driver.find_elements(By.CSS_SELECTOR, "div.link-interna a[href]")]
    paginas = [b.text for b in driver.find_elements(By.CSS_SELECTOR, "ul.pagination button")]
    return cards, paginas


def _esperar_lista_mudar(driver, antes, segundos=20):
    """Depois de um clique em filtro ou página, espera a lista trocar. Se não
    trocar (o filtro não mudou nada), segue em frente."""
    try:
        WebDriverWait(driver, segundos).until(lambda d: _estado_da_lista(d) != antes)
    except TimeoutException:
        pass


def _listar_chamadas_finep(driver, relatorio):
    try:
        driver.get(URL_FINEP)
        WebDriverWait(driver, 60).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, "div.link-interna"))
        )
    except (WebDriverException, TimeoutException) as e:
        raise ColetaFalhou(
            f"Não foi possível carregar a lista de oportunidades em {URL_FINEP}: {getattr(e, 'msg', None) or e}"
        ) from e

    for filtro in FILTROS_FINEP:
        caixas = driver.find_elements(By.ID, filtro)
        if not caixas:
            relatorio["avisos"].append(f"{URL_FINEP}: filtro '{filtro}' não encontrado")
            continue
        if not caixas[0].is_selected():
            # clique de verdade no rótulo: o clique via JavaScript não dispara o filtro
            rotulo = driver.find_elements(By.CSS_SELECTOR, f"label[for='{filtro}']")
            alvo = rotulo[0] if rotulo else caixas[0]
            driver.execute_script("arguments[0].scrollIntoView({block: 'center'})", alvo)
            antes = _estado_da_lista(driver)
            alvo.click()
            _esperar_lista_mudar(driver, antes)
            if not caixas[0].is_selected():
                relatorio["avisos"].append(f"{URL_FINEP}: filtro '{filtro}' não pôde ser aplicado")

    urls = []
    for _ in range(_MAX_PAGINAS_FINEP):
        urls += [u for u in _links_das_chamadas(driver) if u not in urls]
        proxima = driver.find_elements(By.CSS_SELECTOR, "ul.pagination li.page-item:last-child")
        if not proxima or "disabled" in (proxima[0].get_attribute("class") or ""):
            break
        antes = _estado_da_lista(driver)
        driver.execute_script("arguments[0].click()", proxima[0].find_element(By.TAG_NAME, "button"))
        _esperar_lista_mudar(driver, antes)
        if _estado_da_lista(driver) == antes:  # a página não avançou
            break
    return urls


def _data_publicacao_finep(texto):
    """A FINEP mostra a publicação no formato americano (MM/DD/AA)."""
    texto = (texto or "").strip()
    for formato in ("%m/%d/%y", "%d/%m/%Y"):
        try:
            return datetime.strptime(texto, formato).strftime("%d/%m/%Y")
        except ValueError:
            continue
    return "--"


def _documentos_finep(driver):
    """Linhas da tabela "Lista de Documentos": [(nome, link do PDF)]."""
    documentos = []
    for linha in driver.find_elements(By.XPATH, "//table//tr[td]"):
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


def _ler_pagina_finep(driver, url):
    """Lê a página de uma chamada pública da FINEP. Devolve (dados, avisos), ou
    (None, avisos) se a chamada já encerrou ou não tem prazo de envio: o filtro
    "Aberta" do site também traz chamadas antigas, sem prazo nenhum.
    Levanta ValueError com a explicação se faltar algo essencial."""
    driver.get(url)
    # a página termina de ser montada depois do carregamento: um elemento lido
    # cedo demais pode "sumir" (stale). Nesse caso, lê de novo.
    for tentativa in range(3):
        try:
            return _ler_dados_finep(driver, url)
        except StaleElementReferenceException:
            if tentativa == 2:
                raise ValueError("a página mudou durante a leitura (tente de novo)")
            WebDriverWait(driver, 5).until(lambda d: d.execute_script("return document.readyState") == "complete")


def _ler_dados_finep(driver, url):
    avisos = []

    titulos = [h.text.strip() for h in driver.find_elements(By.TAG_NAME, "h2") if h.text.strip()]
    titulo = titulos[0] if titulos else ""
    if not titulo:
        titulo = (driver.title or "").rsplit(" - Finep", 1)[0].strip()
        if titulo:
            avisos.append("título lido do cabeçalho da página (sem <h2>)")
    if not titulo:
        raise ValueError("título da chamada não encontrado")

    prazo = driver.find_elements(By.CSS_SELECTOR, ".dado-map.prazo")
    datas = _RE_DATA.findall(prazo[0].text) if prazo else []
    prazo_final = datas[0] if datas else "--"
    publicacao = driver.find_elements(By.CSS_SELECTOR, ".dado-map.data-publicacao")
    prazo_inicial = _data_publicacao_finep(publicacao[0].text) if publicacao else "--"
    if prazo_final == "--" or datetime.strptime(prazo_final, "%d/%m/%Y").date() < date.today():
        return None, avisos

    documentos = _documentos_finep(driver)
    sem_errata = [(nome, link) for nome, link in documentos if not _RE_ERRATA_FINEP.search(nome)]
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
        if link != link_edital and _RE_ERRATA_FINEP.search(nome)
    ]

    codigo = re.search(r"\b\d{1,3}/\d{4}\b", titulo)
    return {
        "titulo": titulo,
        "organizacao": "FINEP",
        "prazo_inicial": prazo_inicial,
        "prazo_final": prazo_final,
        "pagina_link": url,
        "edital_link": link_edital,
        "codigo": codigo.group(0) if codigo else None,
        "erratas": erratas,
    }, avisos


def scrapingFINEP(editaisCadastrados=None):
    """Coleta as chamadas públicas abertas e não reembolsáveis da FINEP.

    Mesmo contrato de scrapingFAPESC: devolve {"fonte", "editais", "paginas",
    "vencidos", "falhas", "avisos"} e levanta ColetaFalhou se nem a lista abrir.
    """
    print("\n-------------------\nConexão: Site FINEP\n-------------------\n")
    relatorio = {"fonte": "FINEP", "editais": [], "paginas": 0, "vencidos": 0, "falhas": [], "avisos": []}
    driver = None
    try:
        try:
            driver = conectarWebDriver()
            driver.set_window_size(1400, 1000)  # os filtros ficam na lateral: precisam estar visíveis
            driver.set_page_load_timeout(60)
        except WebDriverException as e:
            raise ColetaFalhou(f"Não foi possível abrir o Chrome: {e.msg or e}") from e

        urls = _listar_chamadas_finep(driver, relatorio)
        relatorio["paginas"] = len(urls)

        for i, url in enumerate(urls, start=1):
            print(f"\n | [{i}/{len(urls)}] Acessando chamada [{url[:70]}]...")
            try:
                dados, avisos = _ler_pagina_finep(driver, url)
            except (ValueError, WebDriverException) as e:
                motivo = str(e) if isinstance(e, ValueError) else (e.msg or str(e))
                print(f"Erro ao ler a página: {motivo}")
                relatorio["falhas"].append({"pagina": url, "erro": motivo})
                continue
            relatorio["avisos"] += [f"{url}: {a}" for a in avisos]

            if dados is None:
                print(" Chamada encerrada ou sem prazo de envio! Avançando...")
                relatorio["vencidos"] += 1
                continue

            print("Chamada lida com sucesso!")
            relatorio["editais"].append(dados)

        print("\nColeta de editais FINEP concluída!")
        return relatorio
    finally:
        if driver is not None:
            driver.quit()


# site cnpq


def scrapingCNPQ(editaisCadastrados):
    driver = None
    try:
        print(" \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n \n")
        print("\n-------------------\nConexão: Site CNPQ\n-------------------\n")

        print("Carregando...")

        resultadosCNPQ = []
        erratasCNPQ = []

        driver = conectarWebDriver()
        driver.set_page_load_timeout(30)

        try:
            driver.get("http://memoria2.cnpq.br/web/guest/chamadas-publicas")
        except:
            print("Erro ao acessar: CNPQ")

        import time
        time.sleep(5)

        WebDriverWait(driver, 60).until(
            lambda d: d.execute_script(
                "return document.readyState") == "complete"
        )

        chamadas = WebDriverWait(driver, 60).until(
            EC.presence_of_all_elements_located(
                (By.CSS_SELECTOR, "li[tabindex='0']"))
        )

        titulos = []
        linksEdital = []

        for edital in editaisCadastrados:
            titulos.append(edital["titulo"])
            linksEdital.append(edital["editalLink"])

        # coleta dados dos editais
        for i, chamada in enumerate(chamadas, start=1):
            print(
                f"\n[{i}/{len(chamadas)}] Acessando edital [{chamada.text[:60]}]...")
            try:
                titulo = WebDriverWait(chamada, 10).until(
                    lambda el: el.find_element(By.TAG_NAME, "h4")
                ).text

                linkEditalA = chamada.find_element(
                    By.CSS_SELECTOR, 'a[alt="Chamada"]')
                linkEdital = linkEditalA.get_attribute("href")

                pularURL = False

                if linkEdital in linksEdital and titulo in titulos:
                    print(f"Edital já cadastrado! Avançando...")
                    pularURL = True
                    break
                # busca erratas
                elif linkEdital not in linksEdital and titulo in titulos:
                    print(f"Errata encontrada! Anotando...")
                    errata = {
                        "link": linkEdital,
                        "titulo": titulo,
                        "linha": edital['linha']
                    }
                    erratasCNPQ.append(errata)
                    continue

                if pularURL == True:
                    continue

                prazos = chamada.find_element(
                    By.CSS_SELECTOR, "ul.datas li:nth-child(1)").text
                prazoInicial = prazos[:10]
                prazoFinal = prazos[13:]

                linkWebDiv = chamada.find_element(
                    By.CSS_SELECTOR, "div.controls input")
                url = linkWebDiv.get_attribute("value")

                organizacao = "CNPQ"

            except Exception as e:
                print(e)
                continue

            resultado = {
                "titulo": titulo,
                "organizacao": organizacao,
                "prazo_inicial": prazoInicial,
                "prazo_final": prazoFinal,
                "pagina_link": url,
                "edital_link": linkEdital
            }

            print("Edital encontrado com sucesso!")
            resultadosCNPQ.append(resultado)

        print("\noleta de editais CNPQ concluída com sucesso!")
        return resultadosCNPQ, erratasCNPQ

    except WebDriverException as e:
        print("Erro ao acessar site CNPQ.")
        return [], []

    finally:
        if driver is not None:
            driver.quit()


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
