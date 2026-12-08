import { usuarioAtual } from "../api/client.js";

import { useState, useRef, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FolderPlusIcon, EllipsisVerticalIcon, EyeIcon, TrashIcon, CalendarIcon, PencilSquareIcon } from "@heroicons/react/24/solid";
import IdentificacaoEdital from "./IdentificacaoEdital.jsx";
import ExcluirEditalModal from "./ExcluirEditalModal.jsx";
import Selo, { tomDoPrazo } from "./Selo.jsx";
import CategoriaTag from "./CategoriaTag.jsx";
import AvisoPrazoSubmissao from "./AvisoPrazoSubmissao.jsx";
import { parseData, formatarData, statusEdital, diasRestantes, textoUrgencia, prazoSubmissao } from "../utils/datas.js";

export default function EditalCard({ edital, novo = false, modo = "completo", onRemovido }) {
  const navigate = useNavigate();
  const status = statusEdital(prazoSubmissao(edital));
  const encerrado = modo === "vencido" || status === "Vencido";
  const dias = diasRestantes(prazoSubmissao(edital));
  const [modalDeletarAberto, setModalDeletarAberto] = useState(false);

  const usuario = useMemo(
    () => usuarioAtual(),
    []
  );
  const isGerente = usuario?.cargo === "GERENTE";

  const [menuAberto, setMenuAberto] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    function handleClickFora(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuAberto(false);
      }
    }
    document.addEventListener("mousedown", handleClickFora);
    return () => document.removeEventListener("mousedown", handleClickFora);
  }, []);

  // =======================================
  //                DELETAR
  // =======================================

  function handleDeletar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);

    setModalDeletarAberto(true);
  }



  // =======================================
  //                OUTROS
  // =======================================

  function handleAbrirMenu(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto((prev) => !prev);
  }

  function handleEditar(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}/editar`);
  }

  function handleAcessarDetalhes(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}`);
  }

  function handleEnviarProjeto(event) {
    event.preventDefault();
    event.stopPropagation();
    setMenuAberto(false);
    navigate(`/editais/${edital.id}/cadastrar-projeto`);
  }

  return (
    <>
    {/* O card inteiro é clicável por um link "esticado" sobre ele (em vez de um <a>
        envolvendo tudo, que deixaria links/botões dentro de outro link). Os controles
        ficam acima dele com `relative z-10`. */}
    <div
      className={
        "relative flex h-full flex-col rounded-xl border bg-white p-5 shadow-sm transition hover:border-primaria hover:shadow-md " +
        (novo ? "border-primaria" : "border-borda")
      }
    >
      <Link
        to={`/editais/${edital.id}`}
        aria-label={`Ver edital ${edital.codigo ? `N° ${edital.codigo}` : edital.titulo}`}
        className="absolute inset-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaria"
      />
      <div className="flex items-start justify-between gap-2">
        {edital.prazo_submissao ? (
          <AvisoPrazoSubmissao edital={edital} compacto />
        ) : (
          <Selo tom={status === "Sem prazo" ? "neutro" : tomDoPrazo(dias, encerrado)} tamanho="md" ponto>
            {textoUrgencia(dias, status)}
          </Selo>
        )}

        <div className="relative z-20 flex items-center gap-1">
          {novo && (
            <Selo tom="marca">Novo</Selo>
          )}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="Mais opções"
              onClick={handleAbrirMenu}
              className="rounded-full p-1 transition hover:bg-gray-100"
            >
              <EllipsisVerticalIcon className="h-5 w-5 text-gray-500" />
            </button>

            {menuAberto && (
              <div className="absolute right-0 top-full mt-2 z-50 min-w-[210px] rounded-lg border border-gray-200 bg-white p-2 shadow-lg">
                <button
                  type="button"
                  onClick={handleAcessarDetalhes}
                  className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                >
                  <EyeIcon className="text-texto-suave mr-2 inline size-4" />
                  Acessar detalhes
                </button>

                {!encerrado && (
                  <button
                    type="button"
                    onClick={handleEnviarProjeto}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                  >
                    <FolderPlusIcon className="text-texto-suave mr-2 inline size-4" />
                    Submeter projeto
                  </button>
                )}

                {isGerente && <div className="my-1 h-px bg-gray-200" />}

                {isGerente && (
                  <button
                    type="button"
                    onClick={handleEditar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-texto-suave hover:bg-texto-suave/10"
                  >
                    <PencilSquareIcon className="text-texto-suave mr-2 inline size-4" />
                    Editar edital
                  </button>
                )}

                {isGerente && (
                  <button
                    type="button"
                    onClick={handleDeletar}
                    className="cursor-pointer flex items-center w-full rounded-md px-3 py-2 text-left text-sm font-medium leading-snug text-perigo hover:bg-perigo/10"
                  >
                    <TrashIcon className="text-perigo mr-2 inline size-4" />
                    Deletar
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col">
        <IdentificacaoEdital edital={edital} className="mt-4" />
        {edital.resumo && (
          <p className="mt-2 text-xs leading-relaxed text-gray-500 line-clamp-3">{edital.resumo}</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-300 pt-4">
        <div className="flex items-center gap-3">
          {edital.tag && <CategoriaTag>{edital.tag}</CategoriaTag>}
          <span className="flex items-center gap-1.5 text-xs text-gray-500" title="Prazo oficial do edital">
            <CalendarIcon className="h-3.5 w-3.5" />
            {parseData(edital.prazo_final)
              ? `Prazo do edital: ${formatarData(edital.prazo_final)}`
              : "Prazo do edital não informado"}
          </span>
        </div>

        {!encerrado && (
          <Link
            to={`/editais/${edital.id}/cadastrar-projeto`}
            className="relative z-10 ml-auto inline-flex items-center gap-1.5 rounded-lg border border-primaria bg-primaria px-3 py-1.5 text-xs font-semibold text-white transition hover:border-primaria-escura hover:bg-primaria-escura"
          >
            <FolderPlusIcon className="h-4 w-4" />
            Submeter projeto
          </Link>
        )}
      </div>
    </div>

    <ExcluirEditalModal
        edital={edital}
        aberto={modalDeletarAberto}
        aoFechar={() => setModalDeletarAberto(false)}
        aoExcluir={(id) => {
          setModalDeletarAberto(false);
          onRemovido?.(id);
        }}
      />

    </>
  );
}

