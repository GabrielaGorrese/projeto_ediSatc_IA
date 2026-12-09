# WebNIT SATC — Gestão de editais e projetos de PD&I

Sistema web do NIT (Núcleo de Inovação Tecnológica) da SATC para acompanhar
editais públicos de fomento e os projetos submetidos a eles. A coleta dos editais
é automática, e um modelo generativo (Google Gemini) resume e classifica cada um.
Gerentes revisam os editais antes de publicá-los, e os colaboradores montam
projetos com equipe e anexos, que passam por aprovação.

O sistema nasceu como projeto final da disciplina de Inteligência Artificial e
depois foi ampliado com triagem, projetos, notificações e dashboard.

## Integrantes

- Brendon Cordova Silveira
- Bruno Pagani Rampinelli
- Gabriela de Souza Gorrese
- Isabela Zanette Martinello
- João Henrique Camilo Fogaça

## Sumário

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Técnica de IA](#técnica-de-ia)
- [Como funciona](#como-funciona)
- [Tecnologias](#tecnologias)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Pré-requisitos](#pré-requisitos)
- [Configuração](#configuração)
- [Como executar](#como-executar)
- [Como usar](#como-usar)
- [Triagem de editais](#triagem-de-editais)
- [Projetos](#projetos)
- [Endpoints da API](#endpoints-da-api)
- [Limitações e observações](#limitações-e-observações)

## Sobre o projeto

A análise manual de editais de fomento é lenta e repetitiva: é preciso abrir cada
PDF, ler o documento inteiro e extrair as informações relevantes. E, depois de
encontrado o edital, a submissão de projetos costuma ser controlada em planilhas e
e-mails. Este sistema reúne as duas etapas.

**Persona:** equipes de pesquisa e inovação de instituições de ciência e
tecnologia, como o Centro Tecnológico SATC, e os gerentes do NIT que coordenam as
submissões.

## Funcionalidades

Há dois perfis: **colaborador** (quem se cadastra) e **gerente** (criado pelo
script `criar_gerente`, veja [Primeiro gerente](#3-primeiro-gerente)).

- **Coleta e resumo automáticos**: o pipeline busca editais abertos da FAPESC e da FINEP, lê o
  PDF e gera um resumo estruturado com IA (objetivo, áreas, bolsas, prazos,
  perfis). Retificações viram *erratas* do edital já cadastrado.
- **Triagem** (gerentes): todo edital coletado passa por revisão antes de ficar
  visível. O gerente corrige o texto, anexa arquivos, aceita ou descarta. Editais
  também podem ser cadastrados à mão.
- **Editais** (todos): lista de abertos e vencidos com filtros por prazo e
  organização, e detalhe com resumo, arquivos e prazo de submissão.
- **Projetos**: o colaborador submete um projeto a um edital, com coordenador,
  equipe, valor, ODS, áreas e anexos. Gerentes aprovam ou arquivam (com motivo).
  Cada projeto tem um histórico com comentários, respostas e anexos.
- **Notificações**: avisos de novos editais na triagem, mudanças de status,
  comentários, entrada na equipe e exclusões.
- **Dashboard** (gerentes): indicadores de editais e projetos.
- **Perfil**: foto, dados, áreas de interesse e os projetos de que a pessoa
  participa.

## Técnica de IA

A técnica principal é **Modelo Generativo via API (Google Gemini)**.

O texto extraído do PDF do edital é enviado ao modelo (SDK `google-genai`) junto
com um prompt e um esquema de saída (JSON). O esquema obriga a IA a responder sempre na mesma
estrutura, o que torna o resultado confiável para ser gravado no banco e exibido
na interface. A IA é responsável por gerar o conteúdo apresentado ao usuário
(resumo, classificação por área e perfis sugeridos) — ou seja, ela não é
decorativa: o resultado depende diretamente dela.

Detalhes em [`backend/resumo/resumoGemini.py`](backend/resumo/resumoGemini.py):

- editais muito longos são cortados em `GEMINI_MAX_CARACTERES` (padrão 300.000),
  mantendo o começo e o fim do documento, e o gerente vê um aviso;
- PDFs **escaneados** (só imagem) são enviados inteiros ao Gemini, que lê o
  documento (até 18 MB); o resumo vem marcado com um aviso para conferência;
- erros temporários da API (limite de uso, indisponibilidade) são repetidos
  automaticamente; se ainda assim o resumo falhar, o edital entra na triagem com
  o motivo da falha (veja [Triagem de editais](#triagem-de-editais)).

Há também uma **alternativa local opcional**, o Ollama (`IA_PROVEDOR=ollama`), que
usa o mesmo prompt e o mesmo esquema de saída. Ele não lê PDFs escaneados.

### Curadoria de editais e guia com IA

Na revisão de cada edital da triagem há o formulário do **Procedimento de Curadoria
e Elegibilidade de Editais (V2)**: dados da avaliação (responsável, cargo, datas),
os 6 critérios eliminatórios (Sim/Não) e, se reprovado, o motivo principal. A API
só aceita o edital com todos os critérios em "Sim" (regras em
[`backend/curadoria.py`](backend/curadoria.py)); um edital reprovado é descartado
com o motivo escolhido.

Quando um edital chega à triagem (busca automática ou cadastro manual), o Gemini já faz
sozinho uma avaliação pelos mesmos critérios (se ainda não houver uma ao abrir a página,
ela começa na hora)
([`backend/resumo/curadoriaGemini.py`](backend/resumo/curadoriaGemini.py)): para
cada critério, um ✓ (atendido), um ✗ (não atendido) ou um ? (sem informação
suficiente), com a justificativa, e uma recomendação geral (aprovar, revisar ou
reprovar), que aparece também na lista da triagem. É só um guia: quem decide é o gerente.
O perfil da instituição usado pela IA pode ser ajustado em `PERFIL_INSTITUCIONAL`.

## Como funciona

```
Coleta FAPESC / FINEP (Selenium)
   → Extração de texto do PDF (PyPDF2)
   → Resumo e classificação (Google Gemini)
   → Armazenamento (PostgreSQL)
   → API (FastAPI)
   → Interface (React)
```

O fluxo completo (coleta → resumo → gravação) é orquestrado por
[`backend/pipeline.py`](backend/pipeline.py). Ele pode ser executado diretamente
pelo terminal, disparado pela interface através do botão **"Buscar novos
editais"** ou rodar sozinho: a API faz uma **busca automática por dia** em todas
as fontes, às 14:00 (`BUSCA_AUTOMATICA_HORARIO`). A tela de triagem mostra quando
será a próxima.

> **Nota:** o pipeline coleta editais da **FAPESC** e da **FINEP** (a lista de
> fontes vem de `pipeline.FONTES` e é a mesma que aparece no seletor da tela de
> triagem). Os coletores de CNPq e CAPES existem em
> [`backend/scraping/scraping.py`](backend/scraping/scraping.py), mas ainda não
> foram adaptados nem validados contra os sites atuais.
>
> Na FINEP, o coletor abre `finep.gov.br/oportunidades`, aplica os filtros
> "Inscrição: Aberta" e "Não reembolsável", percorre a paginação e lê só as
> **chamadas públicas** (as linhas de crédito e programas permanentes ficam de
> fora). Como o filtro "Aberta" do site também traz chamadas antigas, só entram as
> que têm prazo de envio ainda não vencido. O PDF é o documento "Edital" da lista
> de documentos, e os documentos de retificação/rerratificação viram erratas.
>
> As chamadas da FINEP não têm número oficial. O WebNIT numera cada uma ao gravá-la
> como `FINEP-NN/AAAA`: sequência por ano de publicação, na ordem de entrada no
> sistema (migração `0011_numeracao_finep.sql` numera as que já existiam). Nos
> números grandes da interface aparece só `N° NN/AAAA`, porque a agência já está
> logo acima; passar o mouse explica que é uma numeração interna.

Detalhe do pipeline ([`pipeline.py`](backend/pipeline.py)):

1. Registra a execução em `pipeline_execucoes`. Isso também é a **trava**: só uma
   execução (busca ou nova tentativa de resumo) roda por vez; uma segunda recebe
   `409` dizendo quem iniciou a atual e quando.
2. Faz o **scraping da fonte escolhida** (Selenium + Chrome headless). O coletor tem
   seletores alternativos e devolve um relatório do que não conseguiu ler.
3. Separa o que é novo do que já está no banco (mesmo PDF, mesma página ou mesmo
   título). Retificações publicadas na página e PDFs novos de um edital já
   cadastrado viram **erratas** daquele edital (tabela `edital_erratas`) e os
   gerentes são notificados; não entram como edital duplicado.
4. Para cada edital novo (até `LIMITE_EDITAIS`, se definido): baixa o PDF,
   **resume com a IA** e **grava no banco** em *triagem*. Se o resumo falhar, o
   edital entra assim mesmo, marcado com o motivo da falha.
5. Tenta de novo os resumos que falharam em execuções anteriores (até 3 tentativas
   por edital).
6. Opcionalmente grava os novos no Google Sheets (se `GRAVAR_SHEETS=true`).
7. Finaliza a execução como *concluída*, *concluída com alertas* ou *falhou* e
   **notifica quem pediu a busca**. Pelo terminal, os gerentes só são avisados se
   algo precisar de atenção. Se a página de chamadas não tiver editais ou nenhuma
   página puder ser lida, o alerta diz que o layout do site pode ter mudado.

## Tecnologias

### Backend (Python 3.12+)

- **FastAPI** + **Uvicorn** — API REST e servidor
- **Selenium** — coleta (web scraping) no site da agência
- **PyPDF2** — extração do texto dos PDFs
- **google-genai** — resumo e classificação via Google Gemini
- **psycopg** — acesso ao PostgreSQL
- **Pydantic** — validação dos dados recebidos pela API
- **python-dotenv** — leitura das variáveis de ambiente
- **requests** — download dos PDFs e chamada ao Ollama
- **hashlib** + **secrets** — hash de senha (PBKDF2-SHA256)
- **gspread** + **google-auth** — integração opcional com Google Sheets

### Frontend

- **React 18** + **React Router 7** — interface e navegação entre telas
- **Vite 5** — ambiente de desenvolvimento e build
- **Tailwind CSS 4** — estilização

### Banco de dados

- **PostgreSQL**

## Estrutura de pastas

```
projeto_ediSatc_IA/
├── backend/
│   ├── api/servidor.py         # API FastAPI (endpoints)
│   ├── pipeline.py             # orquestra coleta → resumo → banco
│   ├── scraping/scraping.py    # coletores por agência (Selenium)
│   ├── resumo/resumoGemini.py  # resumo/classificação (Gemini e Ollama)
│   ├── banco/                  # conexão (pool), migrações versionadas e repositório (PostgreSQL)
│   ├── auth.py                 # hash e verificação de senha
│   ├── config.py               # leitura das variáveis de ambiente
│   ├── planilha/               # integração opcional com Google Sheets
│   ├── scripts/criar_gerente.py  # cria um usuário GERENTE pelo terminal
│   ├── api/uploads/            # arquivos enviados (criada em uso, fora do git)
│   └── requirements.txt
├── src/                        # frontend React
│   ├── api/client.js           # cliente HTTP da API (endereço, token, sessão)
│   ├── App.jsx                 # rotas (públicas, logadas e só de gerentes) e 404
│   ├── components/             # componentes (cards, modais, formulário de projeto...)
│   ├── hooks/                  # hooks (busca de usuários, acompanhamento do pipeline)
│   ├── utils/                  # datas/prazos e formatação (valores, tamanhos)
│   ├── main.jsx                # ponto de entrada
│   └── pages/                  # telas
├── package.json
└── vite.config.js
```

## Pré-requisitos

- **Python 3.10+** (recomendado 3.12+)
- **Node.js 18+**
- **PostgreSQL** instalado e em execução
- **Google Chrome** instalado (necessário para o Selenium)
- **Chave de API do Google Gemini** (https://aistudio.google.com/)

## Configuração

### 1. Banco de dados

Crie o banco com o mesmo nome usado no `DATABASE_URL` (no exemplo abaixo,
`projeto_ia`):

```sql
CREATE DATABASE projeto_ia;
```

As tabelas são criadas automaticamente pelas migrações quando a API sobe (ou
quando o pipeline roda). Ver [Migrações do banco](#migrações-do-banco).

### Migrações do banco

A estrutura do banco fica em arquivos SQL numerados em
[`backend/banco/migracoes/`](backend/banco/migracoes/) (`0001_base.sql`,
`0002_...`). Cada um é aplicado **uma única vez**, em ordem e dentro de uma
transação, e fica registrado na tabela `schema_migracoes`. A API aplica as
pendentes ao subir; para aplicar à mão:

```bash
cd backend
python -m banco.migrar
```

Para mudar o banco, crie um arquivo novo com o próximo número (ex.:
`0005_minha_mudanca.sql`). **Nunca edite uma migração que já foi aplicada** em
algum ambiente: crie outra que faça o ajuste.

### 2. Variáveis de ambiente

Crie um arquivo `.env` **dentro da pasta `backend`** com o conteúdo abaixo,
substituindo pelos seus valores. Este arquivo **não deve ser versionado**.

```env
# Obrigatórios
DATABASE_URL=postgresql://usuario:senha@localhost:5432/projeto_ia
GEMINI_API_KEY=sua_chave_do_gemini_aqui
GEMINI_MODELO=gemini-2.5-flash

# Opcional: limita quantos editais a IA resume por execução (0 = sem limite).
# Os que sobrarem entram na próxima busca.
LIMITE_EDITAIS=0

# Opcional: horário (de Brasília) da busca automática diária em todas as fontes.
# Se a API estiver desligada nesse horário, a busca roda quando ela subir, no
# mesmo dia. Vazio ou "desligada" desativa a busca automática.
BUSCA_AUTOMATICA_HORARIO=14:00

# Opcional: qual IA resume os editais (gemini ou ollama) e o tamanho máximo
# do texto enviado ao Gemini, em caracteres
IA_PROVEDOR=gemini
GEMINI_MAX_CARACTERES=300000

# Opcional: perfil da instituição usado pelo guia de curadoria com IA
# (natureza jurídica, cursos, laboratórios, grupos de pesquisa...)
PERFIL_INSTITUCIONAL=
# Opcional: gera o guia de curadoria sozinho quando o edital chega (padrão true)
CURADORIA_IA_AUTOMATICA=true

# Opcional: gravação em Google Sheets (requer credenciais/minha-conta-sheets.json).
# Só grava com true/1/sim.
GRAVAR_SHEETS=false
PLANILHA_ID=

# Opcional: alternativa local ao Gemini via Ollama (só o endereço do servidor)
OLLAMA_URL=http://localhost:11434
OLLAMA_MODELO=qwen2.5:7b
OLLAMA_NUM_CTX=8192

# Opcional: endereços do frontend aceitos pela API (CORS), separados por vírgula.
# Sem isso: localhost:5173 e, num Codespace, a porta 5173 do próprio Codespace.
CORS_ORIGINS=
# Opcional: duração do login, em horas
SESSAO_HORAS=12
# Opcional: tamanho do pool de conexões da API
DB_POOL_MIN=1
DB_POOL_MAX=10

# E-mail (SMTP): envia a senha dos pesquisadores externos cadastrados na equipe
# de um projeto. Sem SMTP_HOST esse cadastro fica indisponível.
SMTP_HOST=smtp.exemplo.com
SMTP_PORTA=587
SMTP_USUARIO=
SMTP_SENHA=
# true: SSL direto (porta 465); false: STARTTLS (porta 587)
SMTP_SSL=false
# Remetente (padrão: SMTP_USUARIO)
SMTP_REMETENTE=WebNIT SATC <nit@satc.edu.br>
# Endereço do frontend, usado no link do e-mail
FRONTEND_URL=
# Só em desenvolvimento: escreve o e-mail (com a senha) no log da API em vez de enviar
EMAIL_CONSOLE=false
```

### 3. Primeiro gerente

O cadastro pela tela cria colaboradores. Para criar um gerente (necessário para
triagem, dashboard e aprovação de projetos), com o banco configurado:

```bash
cd backend
python -m scripts.criar_gerente
```

## Como executar

O backend e o frontend rodam em paralelo, em terminais separados.

**Endereço da API no frontend:** defina `VITE_API_URL` num arquivo `.env` na raiz
(veja [`.env.example`](.env.example)). Sem ela, o frontend usa o endereço em que
está aberto, trocando a porta por **8000**: `http://localhost:5173` chama
`http://localhost:8000` e, num GitHub Codespace, `https://<codespace>-5173.app.github.dev`
chama `https://<codespace>-8000.app.github.dev`. Assim funciona em qualquer máquina
ou Codespace sem editar código.

**CORS no backend:** por padrão a API aceita o front em `localhost:5173` e, dentro
de um Codespace, o endereço público da porta 5173 desse Codespace. Para outros
endereços, defina `CORS_ORIGINS` no `backend/.env` (separados por vírgula).

### Backend (primeira vez)

```powershell
# 1. Entre na pasta do backend
cd backend

# 2. Crie o ambiente virtual
python -m venv venv

# 3. Ative o ambiente virtual
# Windows (PowerShell):
.\venv\Scripts\Activate.ps1
# Windows (CMD):
venv\Scripts\activate
# Linux/Mac:
source venv/bin/activate

# 4. Instale as dependências
pip install -r requirements.txt

# 5. Inicie o servidor (cria/atualiza as tabelas ao subir)
uvicorn api.servidor:app --reload --port 8000

# 6. (Opcional) Traga os primeiros editais
#    (requer Google Chrome instalado e GEMINI_API_KEY válida)
python pipeline.py
```

As tabelas são criadas pelas migrações quando a API sobe, então o login e o
cadastro já funcionam num banco vazio. A API ficará disponível em `http://localhost:8000` e a
documentação interativa em `http://localhost:8000/docs`.

> Se o atalho `uvicorn` não for reconhecido, ative o venv antes ou use o Python do
> ambiente diretamente:
> `.\venv\Scripts\python.exe -m uvicorn api.servidor:app --reload --port 8000`
> Em ambos os casos, rode **de dentro da pasta `backend`**.

### Backend (próximas vezes)

```powershell
cd backend
.\venv\Scripts\Activate.ps1
uvicorn api.servidor:app --reload --port 8000
```

### Frontend

Em outro terminal, com a API já em execução:

```powershell
# 1. Na raiz do projeto, instale as dependências
npm install

# 2. Inicie o servidor de desenvolvimento
npm run dev
```

O frontend ficará disponível em `http://localhost:5173`.

As páginas internas exigem login (quem não está logado vai para o login e, depois
de entrar, volta para a página que tentou abrir). Dashboard e triagem são só para
gerentes, e endereços inexistentes mostram uma página 404. Essas proteções são de
navegação; quem garante o acesso aos dados é a API, que confere o token e o cargo
em cada requisição.

## Como usar

1. Crie um gerente pelo script (veja [Primeiro gerente](#3-primeiro-gerente)) e
   acesse `http://localhost:5173`. Colaboradores se cadastram pela tela,
   escolhendo suas áreas de interesse.
2. Como gerente, abra **Triagem de editais** e clique em **"Buscar novos
   editais"**. A coleta roda em segundo plano e a tela mostra o andamento; ao
   terminar, você é notificado.
3. Revise os editais coletados e **aceite** os que devem ficar visíveis.
4. Em **Editais**, qualquer usuário abre o detalhe e clica em **"Submeter
   projeto"** para cadastrar um projeto com equipe e anexos.
5. Em **Projetos**, gerentes aprovam ou arquivam; todos acompanham pelo histórico
   e pelas notificações.

## Triagem de editais

Os editais coletados pelo pipeline **não aparecem para todos**: eles entram em
*triagem* e só usuários com cargo **GERENTE** os enxergam, na página **Triagem de
editais** (menu lateral, com contador de pendentes). Ali o gerente pode:

- corrigir os textos gerados pela IA (título, prazos, resumo, áreas, perfis etc.);
- anexar arquivos complementares (até 25 MB cada);
- **aceitar**: o edital passa a aparecer na lista de editais para colaboradores e
  gerentes (com os arquivos anexados);
- **descartar**: o edital vai para a aba **Arquivados** da triagem (e pode ser desarquivado, voltando para **Pendentes**).

Se a IA não conseguir resumir um edital (PDF fora do ar, erro da API, documento
ilegível), ele aparece com o selo **"Resumo da IA falhou"** e o motivo. O gerente
pode preencher os campos à mão ou clicar em **"Tentar resumir de novo"**; a nova
tentativa só preenche campos vazios. O mesmo vale para um edital já aceito. As
**retificações** detectadas aparecem no topo da revisão e na página do edital.

Editais que já existiam antes desse recurso continuam visíveis normalmente. A coluna
`editais.em_triagem` e a tabela `edital_arquivos` fazem parte das migrações em
[`backend/banco/migracoes/`](backend/banco/migracoes/).

## Projetos

Quem cadastra o projeto é o **solicitante** e entra automaticamente na equipe;
ele não pode ser removido dela. Só o solicitante e os gerentes
editam o projeto e a equipe. Os anexos só podem ser baixados pela equipe e pelos gerentes.
Projeto, equipe e arquivos são criados numa transação só: se algo falha, nada
fica gravado pela metade.

Excluir um edital exclui os projetos vinculados. Por isso a tela mostra quais
projetos serão afetados e pede confirmação, e as equipes são avisadas.

## Endpoints da API

A documentação completa e interativa fica em `http://localhost:8000/docs`.
Exceto `/registrar` e `/login`, todas as rotas exigem o cabeçalho
`Authorization: Bearer <token>` devolvido pelo login. As marcadas com **G** são
só para gerentes (`403` para os demais).

| Método | Rota | Descrição |
|--------|------|-----------|
| `POST` | `/registrar`, `/login`, `/logout` | Cadastro, login (devolve o token) e saída |
| `GET`  | `/sessao` | Usuário do token atual |
| `GET`  | `/editais?tag=` | Editais aceitos (filtro opcional por área) |
| `GET`  | `/editais/{id}` | Detalhe de um edital |
| `GET`  | `/editais/{id}/arquivos[/{arquivo_id}/download]` | Arquivos complementares |
| `GET` / `PATCH` | `/editais/{id}/edicao`, `/editais/{id}` | **G** Edição de um edital aceito |
| `POST` / `DELETE` | `/editais/{id}/arquivos[/{arquivo_id}]` | **G** Anexa / remove arquivos |
| `GET`  | `/editais/{id}/impacto-exclusao` | **G** Projetos que seriam excluídos junto |
| `DELETE` | `/editais/{id}?confirmar_projetos=N` | **G** Exclui o edital; com projetos, exige confirmar a quantidade atual (`409` caso contrário) |
| `GET`  | `/triagem/editais?situacao=pendentes\|arquivados` | **G** Editais em triagem |
| `GET`  | `/triagem/editais/contagem` | **G** Quantidade de pendentes e arquivados |
| `POST` | `/triagem/editais` | **G** Cadastra um edital à mão |
| `GET` / `PATCH` | `/triagem/editais/{id}` | **G** Detalhe / edição de um edital em triagem |
| `POST` | `/triagem/editais/{id}/aceitar`, `/descartar`, `/desarquivar` | **G** Decisão da triagem |
| `POST` / `DELETE` | `/triagem/editais/{id}/arquivos[/{arquivo_id}]` | **G** Anexa / remove arquivos |
| `GET`  | `/pipeline/status` | **G** Fontes, execução em andamento e última busca |
| `POST` | `/pipeline/executar?fonte=FAPESC` (ou `FINEP`) | **G** Dispara a coleta em segundo plano (`409` se já houver uma) |
| `GET`  | `/pipeline/execucoes/{id}` | **G** Situação de uma execução |
| `POST` | `/editais/{id}/resumo/reprocessar` | **G** Nova tentativa de resumo |
| `POST` | `/projetos` | Cria o projeto com equipe e arquivos numa transação (`multipart/form-data`: `dados` = JSON com `membros`, e `arquivos`) |
| `GET`  | `/projetos?usuario_id=&edital_id=` | Lista projetos |
| `GET` / `PUT` / `DELETE` | `/projetos/{id}` | Detalhe / edição (aprovar e arquivar são **G**) / exclusão |
| `GET` / `POST` / `DELETE` | `/projetos/{id}/membros[/{membro_id}]` | Equipe |
| `GET` / `POST` / `DELETE` | `/projetos/{id}/arquivos[/upload\|/{arquivo_id}]` | Anexos (download só para equipe e gerentes) |
| `GET`  | `/projetos/{id}/historico` | Linha do tempo: status, comentários e respostas |
| `POST` | `/projetos/{id}/comentarios[/{comentario_id}/resposta]` | Comenta / responde (com anexo opcional) |
| `GET`  | `/usuarios/buscar?q=` | Busca usuários por nome (equipe e coordenador) |
| `GET` / `PUT` | `/usuarios/{id}`, `/usuarios/{id}/areas`, `/usuarios/{id}/foto` | Perfil |
| `GET`  | `/usuarios/{id}/projetos/meus` | Projetos de que o usuário participa |
| `GET`  | `/usuarios/{id}/notificacoes` | Notificações do usuário |
| `PATCH` | `/notificacoes/{id}/lida` | Marca como lida |
| `GET`  | `/dashboard` | **G** Indicadores |

### Notificações de projeto

A equipe do projeto (solicitante e membros) é avisada quando o projeto é aprovado,
arquivado (com o motivo) ou volta para avaliação, sempre com o nome de quem fez a
ação. Comentários avisam a equipe e os gerentes que já atuaram no projeto (se
nenhum atuou ainda, todos os gerentes); respostas avisam quem fez o comentário e
a equipe. Quem entra numa equipe também é avisado.

## Limitações e observações

- O pipeline coleta editais da **FAPESC** e da **FINEP**. Os coletores de CNPq e
  CAPES estão implementados, mas dependem do HTML antigo desses sites e não são
  usados no fluxo atual.
- A coleta depende de **Selenium (Google Chrome)** e de uma **chave válida do
  Gemini**. PDFs escaneados são lidos pelo Gemini (até 18 MB); com o Ollama, eles
  ficam com o resumo em falha para preenchimento manual.
- Os coletores da FAPESC e da FINEP dependem da estrutura dos sites. Quando ela muda, a execução
  termina com alerta e os gerentes são notificados, mas o código precisa de ajuste.
- Não versione `backend/.env` nem `backend/credenciais/minha-conta-sheets.json`:
  contêm segredos e já estão no `.gitignore`.
- Os arquivos enviados (fotos de perfil e anexos) ficam em `backend/api/uploads/`,
  **fora do git**. Em produção, inclua essa pasta no backup junto com o banco: o
  banco guarda só o caminho dos arquivos.
- A API não serve o frontend. Em produção, gere o build com `npm run build` e
  publique a pasta `dist/` num servidor web, com `VITE_API_URL` apontando para a API.
```