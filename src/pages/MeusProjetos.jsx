import SideBar from "../components/SideBar.jsx";
import Header from "../components/Header.jsx";
import { FolderIcon } from "@heroicons/react/24/solid";

export default function MeusProjetos() {

    return (
    <div className="flex h-screen overflow-hidden" style={{ background: '#fff' }}>
        <SideBar className="h-full flex-shrink-0"/>
        <main className="flex-1 overflow-y-auto mx-auto w-full max-w-8xl rounded-xl bg-white px-6 py-6 sm:px-10 sm:py-8">
            <Header modo="voltar"/>
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-2xl font-bold text-[#2C382D]">Meus projetos</h2>
            </div>

            <div>

                <ul className="space-y-2">
                    <li className="flex items-center gap-2 rounded-md border border-borda px-4 py-3 text-sm">
                        <FolderIcon className="h-5 w-5 shrink-0 text-[#B1B1B1]" />
                        <span className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-semibold text-[#2C382D]">Teste</p>
                        <p className="text-xs text-gray-500">aaa
                        </p>
                        </span>
                    </li>
                </ul>

            </div>
            
            <div className="mt-6 h-1 border-b border-borda" />


        </main>
        
        
    </div>
    );
}