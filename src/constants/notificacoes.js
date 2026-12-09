import {
  BellIcon,
  InboxArrowDownIcon,
  DocumentTextIcon,
  DocumentDuplicateIcon,
  CpuChipIcon,
  TrashIcon,
  UserPlusIcon,
  UserMinusIcon,
  CheckBadgeIcon,
  PencilSquareIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  FolderPlusIcon,
  StarIcon,
  ClockIcon,
} from "@heroicons/react/24/outline";

// Ícone e cor de cada tipo de notificação (coluna notificacoes.tipo).
const TIPOS = {
  editais_triagem: { Icone: InboxArrowDownIcon, cor: "text-primaria" },
  edital_area: { Icone: DocumentTextIcon, cor: "text-primaria" },
  errata: { Icone: DocumentDuplicateIcon, cor: "text-amber-600" },
  pipeline: { Icone: CpuChipIcon, cor: "text-gray-500" },
  prazo_submissao: { Icone: ClockIcon, cor: "text-amber-600" },
  projeto_submetido: { Icone: FolderPlusIcon, cor: "text-primaria" },
  equipe: { Icone: UserPlusIcon, cor: "text-primaria" },
  equipe_removido: { Icone: UserMinusIcon, cor: "text-gray-500" },
  coordenador: { Icone: StarIcon, cor: "text-amber-600" },
  status_projeto: { Icone: CheckBadgeIcon, cor: "text-primaria" },
  solicitacao_alteracao: { Icone: PencilSquareIcon, cor: "text-sky-600" },
  reenvio_projeto: { Icone: ArrowPathIcon, cor: "text-primaria" },
  avaliacao_atrasada: { Icone: ExclamationTriangleIcon, cor: "text-red-600" },
  projeto_excluido: { Icone: TrashIcon, cor: "text-red-600" },
};

export function estiloNotificacao(tipo) {
  return TIPOS[tipo] ?? { Icone: BellIcon, cor: "text-primaria" };
}
