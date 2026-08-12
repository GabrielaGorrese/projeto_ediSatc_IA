import { ExclamationCircleIcon } from "@heroicons/react/24/outline";

export default function AvisoVazio({
    mensagem
}){
  return (
    <span className="flex flex-col items-center justify-center">
        <ExclamationCircleIcon className="mx-auto mt-12 h-12 w-12 text-[#a7abb5] stroke-1" />
        <p className="mt-1 text-center text-gray-400">{mensagem}</p>
    </span>
  );
}