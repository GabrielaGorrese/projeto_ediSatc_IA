import { ExclamationCircleIcon } from "@heroicons/react/24/outline";

export default function AvisoVazio({
    mensagem,
    iconClassName = "mt-12"
}){
  return (
    <span className={`flex flex-col items-center justify-center ${iconClassName}`}>
        <ExclamationCircleIcon className="mx-auto h-12 w-12 text-[#a7abb5] stroke-1" />
        <p className="mt-1 text-center text-gray-400">{mensagem}</p>
    </span>
  );
}