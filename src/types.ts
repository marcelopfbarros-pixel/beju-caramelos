export type PaymentMethod = 'pix' | 'debito' | 'credito' | 'dinheiro';

export type PaymentStatus = 'PENDENTE' | 'SINAL' | 'PAGO';

export type BonificadoMotivo =
  | 'INFLUENCIADOR'
  | 'CORTESIA_VIP'
  | 'DEGUSTACAO'
  | 'REPOSICAO_AVARIA'
  | 'EVENTO'
  | 'USO_INTERNO';

export type OrderStatus = 
  | 'PENDENTE' 
  | 'CONFIRMADO' 
  | 'EM_PRODUCAO' 
  | 'PRONTO' 
  | 'EM_ROTA' 
  | 'ENTREGUE' 
  | 'CANCELADO';

export type DeliveryType = 'DELIVERY' | 'RETIRADA';

export type DeliveryShift = 'MANHA' | 'TARDE' | 'NOITE';

export type ProductUnit = 'UN' | 'KG' | 'G' | 'CENTO' | 'CX';

export interface StoreUnit {
  id: string;
  codigo: string;
  nome: string;
  tipo: 'CENTRAL' | 'LOJA';
  cep?: string;
  endereco: string;
  cidade: string;
  telefone: string;
  chavePix: string;
  ativo: boolean;
}

export interface Category {
  id: string;
  nome: string;
  ordem: number;
  ativo: boolean;
}

export interface DigitalMenu {
  id: string;
  slug: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  ordem: number;
  createdAt?: string;
}

export interface Product {
  id: string;
  sku: string;
  descricao: string;
  fotoUrl: string;
  precoUnitario: number;
  unidade: ProductUnit;
  categoriaId: string;
  tempoProducaoMinutos: number;
  ativo: boolean;
  cardapioUnidades?: string[];
  cardapioIds?: string[];
}

export interface OrderItem {
  id: string;
  produtoId: string;
  quantidade: number;
  precoUnitario: number;
  subtotal: number;
  observacoes?: string;
}

export interface Order {
  id: string;
  numeroPedido: string;
  status: OrderStatus;
  dataPedido: string;
  dataHoraEntrega: string;
  dataHoraEntregaFim?: string;
  turnoEntrega?: DeliveryShift;
  tipoEntrega: DeliveryType;
  unidadeOrigemId: string;
  unidadeRetiradaId?: string;
  clienteNome: string;
  clienteTelefone: string;
  clienteEndereco?: string;
  enderecoEntrega?: string;
  valorSubtotal: number;
  taxaEntrega: number;
  desconto: number;
  valorTotal: number;
  formaPagamento: PaymentMethod;
  bonificado?: boolean;
  bonificadoMotivo?: BonificadoMotivo;
  statusPagamento?: PaymentStatus;
  valorPago?: number;
  trocoPara?: number;
  instrucoesPagamento?: string;
  observacoes?: string;
  detalheEntrega?: string;
  motivoCancelamento?: string;
  trackingToken?: string;
  campanhaCodigo?: string;
  itens: OrderItem[];
}

export interface SaveOrderOptions {
  skipStockMovement?: boolean;
  skipWhatsAppNotification?: boolean;
  sourceLeadId?: string;
}

export interface StockItem {
  id: string;
  unidadeId: string;
  produtoId: string;
  quantidadeAtual: number;
  quantidadeMinima: number;
  dataAtualizacao: string;
}

export type StockMovementType = 'ENTRADA' | 'SAIDA' | 'AJUSTE';

export interface StockMovement {
  id: string;
  unidadeId: string;
  produtoId: string;
  tipo: StockMovementType;
  quantidade: number;
  motivo?: string;
  referenciaId?: string;
  dataMovimentacao: string;
}

export type ProductionShift = 'MANHA' | 'TARDE' | 'NOITE';
export type ProductionStatus = 'PLANEJADA' | 'EM_PREPARO' | 'CONCLUIDA' | 'CANCELADA';

export interface ProductionItem {
  produtoId: string;
  quantidadePlanejada: number;
  quantidadeProduzida: number;
  unidadeDestinoId?: string;
  pedidoOrigemNumero?: string;
}

export interface ProductionOrder {
  id: string;
  codigoOrdem: string;
  dataProducao: string;
  turno: ProductionShift;
  status: ProductionStatus;
  unidadeId: string;
  observacoes?: string;
  estoqueMovimentado?: boolean;
  itemStatuses?: Record<string, ProductionStatus>;
  itens: ProductionItem[];
}

export type SidebarScreenId =
  | 'pedidos'
  | 'producao'
  | 'estoque'
  | 'entregas'
  | 'financeiro'
  | 'clientes'
  | 'produtos'
  | 'lojas'
  | 'configuracoes'
  | 'painel';

export interface UserProfile {
  id?: string;
  email: string;
  nome: string;
  avatarUrl: string;
  role: 'ADMIN' | 'GERENTE' | 'ATENDIMENTO' | 'CONFEITEIRO';
  unidadePadraoId: string;
  autenticadoGoogle: boolean;
  ativo?: boolean;
  crmHabilitado?: boolean;
  unidadesPermitidas?: string[];
  telasPermitidas?: SidebarScreenId[];
  senha?: string;
}

export interface CrmSpecialDate {
  id: string;
  label: string;
  mesDia: string; // MM-DD
}

export interface Customer {
  id: string;
  nome: string;
  telefone: string;
  cep?: string;
  endereco: string;
  detalheEntrega?: string;
  observacoes?: string;
  createdAt?: string;
  dataNascimento?: string; // YYYY-MM-DD
  datasEspeciais?: CrmSpecialDate[];
  tags?: string[];
  preferencias?: string;
  aceitaCampanhasWhatsapp?: boolean;
  optinMarketingEm?: string;
  optinMarketingOrigem?: string;
  optoutMarketingEm?: string;
  ultimoContatoCrmEm?: string;
}

// Key format: "YYYY-MM" (e.g. "2026-11"), value: target revenue in BRL
export type MonthlyRevenueGoals = Record<string, number>;

export interface CardapioIntroConfig {
  imageUrl: string;
  phrase: string;
  durationSeconds: number;
}

export interface CardapioThankYouConfig {
  imageUrl: string;
  phrase: string;
  durationSeconds: number;
}

export type FinancialPaymentCategory =
  | 'PIX'
  | 'CARTAO'
  | 'DINHEIRO'
  | 'BOLETO'
  | 'BONIFICADO'
  | 'OUTROS';

export interface FinancialPaymentChannel {
  id: string;
  nome: string;
  categoria: FinancialPaymentCategory;
  exigeNfPadrao: boolean;
  unidadeDestinoId?: string;
  ativo: boolean;
  ordem: number;
}

export type ReconciliationStatus = 'PENDENTE' | 'PARCIAL' | 'CONCILIADO';

export type InvoiceStatus = 'PENDENTE' | 'EMITIDA' | 'DISPENSADA';

export interface OrderFinancialPaymentEntry {
  id: string;
  dataPagamento: string;
  dataExtrato: string;
  meioPagamentoId?: string;
  meioPagamentoNome: string;
  valor: number;
  referenciaExtrato?: string;
  conciliado?: boolean;
}

export interface OrderFinancialRecord {
  id: string;
  pedidoId: string;
  conciliacaoStatus: ReconciliationStatus;
  meioPagamentoId?: string;
  meioPagamentoNome?: string;
  dataPagamento?: string;
  dataExtrato?: string;
  valorConciliado: number;
  lancamentos: OrderFinancialPaymentEntry[];
  referenciaExtrato?: string;
  nfStatus: InvoiceStatus;
  nfDataEmissao?: string;
  nfObservacoes?: string;
  observacoes?: string;
  atualizadoPor?: string;
  updatedAt?: string;
}

export type StatementFormat = 'OFX' | 'CSV' | 'XLSX';
export type StatementEntryStatus = 'PENDENTE' | 'CONCILIADO' | 'PARCIAL' | 'IGNORADO';
export type StatementMatchConfidence = 'EXATO' | 'PROVAVEL' | 'SEM_MATCH';

export interface StatementImportBatch {
  id: string;
  canalId?: string;
  canalNome: string;
  arquivoNome: string;
  formato: StatementFormat;
  periodoInicio?: string;
  periodoFim?: string;
  totalLinhas: number;
  linhasNovas: number;
  linhasDuplicadas: number;
  importadoPor?: string;
  createdAt?: string;
}

export interface StatementAllocation {
  orderId: string;
  amount: number;
}

export interface BankStatementEntry {
  id: string;
  loteId?: string;
  competencia: string;
  canalId?: string;
  canalNome: string;
  dataExtrato: string;
  descricao: string;
  pagadorNome: string;
  referenciaNsu: string;
  valorBruto: number;
  valorTaxa: number;
  valorLiquido: number;
  status: StatementEntryStatus;
  conciliadoPor?: string;
  conciliadoEm?: string;
  ignoradoPor?: string;
  ignoradoEm?: string;
  motivoIgnorado?: string;
  fingerprintHash: string;
  linkedOrderIds: string[];
  allocations: StatementAllocation[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StatementMatchSuggestion {
  statementId: string;
  confidence: StatementMatchConfidence;
  score: number;
  matchedOrderIds: string[];
  reasons: string[];
}

export interface ReconciliationPeriodLock {
  id?: string;
  competencia: string;
  status: 'ABERTO' | 'FECHADO';
  fechadoPor?: string;
  fechadoEm?: string;
  reabertoPor?: string;
  reabertoEm?: string;
  resumoSnapshot?: Record<string, unknown>;
}

export type ActivityNoticeType =
  | 'PEDIDO_CANCELADO'
  | 'PEDIDO_EXCLUIDO'
  | 'NOVO_USUARIO'
  | 'USUARIO_STATUS'
  | 'PEDIDO_ATRASADO'
  | 'ESTOQUE_FALTA'
  | 'PEDIDO_GRANDE'
  | 'PEDIDO_REPOSICAO'
  | 'PEDIDO_BONIFICADO'
  | 'PRODUCAO_CANCELADA'
  | 'NF_PENDENTE'
  | 'CRM_ANIVERSARIO'
  | 'CRM_LEAD_PARADO'
  | 'WHATSAPP_INBOUND'
  | 'OUTRO';

export type ActivityNoticeSeverity = 'ALERTA' | 'DESTAQUE' | 'INFO';

export interface ActivityNoticeEvent {
  id: string;
  tipo: ActivityNoticeType;
  severidade: ActivityNoticeSeverity;
  titulo: string;
  mensagem: string;
  atorNome: string;
  unidadeId?: string;
  referenciaId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type DatabaseEnvironment = 'PRODUCAO' | 'TESTES';

export interface DeliveryFeeZone {
  id: string;
  bairro: string;
  bairroNormalizado: string;
  cepPrefixo?: string;
  unidadeAtendimentoId: string;
  taxaEntrega: number;
  tempoEstimadoMinutos: number;
  ativo: boolean;
  createdAt?: string;
}

export interface PublicOrderTracking {
  numeroPedido: string;
  status: OrderStatus;
  dataPedido: string;
  dataHoraEntrega: string;
  dataHoraEntregaFim?: string;
  turnoEntrega?: DeliveryShift;
  tipoEntrega: DeliveryType;
  clientePrimeiroNome: string;
  valorSubtotal: number;
  taxaEntrega: number;
  desconto: number;
  valorTotal: number;
  formaPagamento: PaymentMethod;
  bonificado?: boolean;
  statusPagamento: PaymentStatus;
  valorPago?: number;
  unidadeOrigemId: string;
  unidadeNome: string;
  unidadeEndereco?: string;
  unidadeCidade?: string;
  unidadeTelefone?: string;
  unidadeChavePix?: string;
  unidadeRetiradaNome?: string;
  unidadeRetiradaEndereco?: string;
  unidadeRetiradaCidade?: string;
  itens: Array<{
    descricao: string;
    quantidade: number;
    precoUnitario: number;
    subtotal: number;
  }>;
}

export interface CrmStageConfig {
  key: string;
  label: string;
  probability: number;
  active: boolean;
  isFixedAnchor?: boolean;
  isLostStage?: boolean;
  order: number;
}

export type CrmPlaybookTriggerType =
  | 'ANTES_ENTREGA'
  | 'POS_ENTREGA'
  | 'SEGUNDA_COMPRA'
  | 'ANIVERSARIO'
  | 'REATIVACAO'
  | 'VIP'
  | 'PERSONALIZADA';

export interface CrmPlaybookConfig {
  id: string;
  nome: string;
  triggerType: CrmPlaybookTriggerType;
  triggerDays: number;
  campanhaCodigo: string;
  template: string;
  active: boolean;
  isTransactional?: boolean;
  isSystem?: boolean;
}

export interface CrmReguasConfig {
  cooldownDays: number;
  vipMinOrders: number;
  vipMinRevenue: number;
  attributionWindowDays: number;
  playbooks: CrmPlaybookConfig[];
}

export type CrmLeadOrigin =
  | 'WHATSAPP'
  | 'INSTAGRAM'
  | 'INDICACAO'
  | 'LOJA_FISICA'
  | 'CARDAPIO_DIGITAL'
  | 'OUTRO';

export type CrmLeadTemperature = 'QUENTE' | 'MORNO' | 'FRIO';

export interface CrmLead {
  id: string;
  clienteId?: string;
  unidadeId: string;
  titulo: string;
  clienteNome: string;
  clienteTelefone: string;
  origem: CrmLeadOrigin;
  etapa: string;
  valorEstimado: number;
  dataEvento?: string;
  temperatura: CrmLeadTemperature;
  motivoPerda?: string;
  pedidoConvertidoId?: string;
  ultimoContatoEm: string;
  responsavelNome?: string;
  observacoes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type CrmInteractionType =
  | 'FOLLOW_UP_LEAD'
  | 'CAMPANHA'
  | 'ANTES_ENTREGA'
  | 'POS_ENTREGA'
  | 'ANIVERSARIO'
  | 'REATIVACAO'
  | 'OPTIN'
  | 'OPTOUT'
  | 'WHATSAPP_OUT'
  | 'WHATSAPP_IN';

export interface CrmInteraction {
  id: string;
  clienteId: string;
  leadId?: string;
  tipo: CrmInteractionType | string;
  canal: 'WHATSAPP' | 'MANUAL' | string;
  campanhaCodigo?: string;
  mensagemResumo?: string;
  csatNota?: number;
  operadorNome: string;
  anexoUrl?: string;
  anexoNome?: string;
  anexoMime?: string;
  createdAt: string;
}

export type CrmRfmSegment = 'VIP' | 'RECORRENTE' | 'NOVO' | 'EM_RISCO' | 'INATIVO';

export type CrmProspectStatus =
  | 'NAO_CONTATADO'
  | 'AGENDADO'
  | 'CONTATADO'
  | 'RESPONDEU'
  | 'PROMOVIDO'
  | 'NAO_CONTATAR';

export interface CrmProspect {
  id: string;
  nome: string;
  telefone: string;
  telefoneNormalizado: string;
  loteOrigem: string;
  status: CrmProspectStatus;
  templateId?: string;
  ultimoContatoEm?: string;
  leadConvertidoId?: string;
  clienteExistenteId?: string;
  observacoes?: string;
  criadoPor?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface CrmProspectAttachment {
  url: string;
  nome: string;
  mime: string;
  incluirLinkNaMensagem?: boolean;
}

export interface CrmProspectTemplate {
  id: string;
  nome: string;
  campanhaCodigo: string;
  mensagem: string;
  active: boolean;
  anexo?: CrmProspectAttachment;
}

export interface CrmProspeccaoConfig {
  dailyCap: number;
  windowStartHHmm: string;
  windowEndHHmm: string;
  minIntervalMin: number;
  maxIntervalMin: number;
  templates: CrmProspectTemplate[];
}

export type CrmProspectQueueMode = 'ASSISTIDO' | 'API';

export type CrmProspectQueueStatus =
  | 'PENDENTE'
  | 'PRONTO'
  | 'ENVIADO'
  | 'FALHOU'
  | 'CANCELADO'
  | 'PAUSADO';

export interface CrmProspectQueueItem {
  id: string;
  prospectId: string;
  loteEnvioId: string;
  templateId: string;
  campanhaCodigo: string;
  mensagemRenderizada: string;
  modoEnvio: CrmProspectQueueMode;
  status: CrmProspectQueueStatus;
  agendadoPara: string;
  enviadoEm?: string;
  tentativas: number;
  erroUltimo?: string;
  operadorNome: string;
  anexoUrl?: string;
  anexoNome?: string;
  anexoMime?: string;
  createdAt: string;
}

export type WhatsAppTransportMode = 'MANUAL_WA_ME' | 'CLOUD_API';

export type WhatsAppMessageDirection = 'INBOUND' | 'OUTBOUND';

export type WhatsAppMessageDeliveryStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed';

export type MetaTemplateCategory = 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';

export type MetaTemplateStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'PAUSED' | 'DISABLED' | string;

export interface MetaTemplateMapping {
  name: string;
  language: string;
  category: MetaTemplateCategory;
  params: string[];
  status?: MetaTemplateStatus;
  lastSyncedAt?: string;
}

export interface CrmWhatsAppCloudConfig {
  transportMode: WhatsAppTransportMode;
  coexistenceEnabled: boolean;
  autoCreateLeadOnInbound: boolean;
  defaultUnitId: string | null;
  defaultPhoneNumberId: string | null;
  unitPhoneNumberIds: Record<string, string>;
  enableApiProspectingQueue: boolean;
  defaultProspectQueueMode?: CrmProspectQueueMode;
  defaultProspectSenderUnitId?: string | null;
  defaultProspectBatchLimit?: number;
  monthlyMarketingLimit: number;
  metaTemplates: Record<string, MetaTemplateMapping>;
}

export interface WhatsAppConversation {
  id: string;
  clienteTelefone: string;
  telefoneNormalizado: string;
  clienteId?: string;
  unidadeId?: string;
  whatsappPhoneNumberId?: string;
  contatoNome?: string;
  modo: string;
  janela24hExpiraEm?: string;
  ultimaMensagemEm?: string;
  naoLidasCount: number;
  ultimaLeituraOperadorEm?: string;
  atribuidoParaEmail?: string;
  atribuidoParaNome?: string;
  atribuidoEm?: string;
  tags?: string[];
  createdAt?: string;
}

export interface WhatsAppMessage {
  id: string;
  conversaId: string;
  whatsappMessageId?: string;
  direcao: WhatsAppMessageDirection;
  remetente: string;
  tipo: 'text' | 'audio' | 'image' | 'document' | 'interactive' | 'template' | string;
  conteudo?: string;
  midiaUrl?: string;
  midiaMime?: string;
  midiaNome?: string;
  statusEntrega?: WhatsAppMessageDeliveryStatus;
  erroDetalhe?: string;
  templateName?: string;
  templateCategoria?: MetaTemplateCategory;
  campanhaCodigo?: string;
  operadorNome?: string;
  operadorEmail?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface WhatsAppChannelMetrics {
  activeWindow24hCount: number;
  deliveredCount: number;
  readCount: number;
  sentOutboundCount: number;
  coexistenceEchoCount: number;
  monthlyMarketingUsed: number;
  optOutCount: number;
}

export interface MetaHealthcheckUnitResult {
  unidadeId: string;
  phoneNumberId: string;
  ok: boolean;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  error: string | null;
}

export interface MetaSyncedTemplate {
  id?: string;
  name: string;
  status: string;
  category: string;
  language: string;
  bodyText?: string;
  headerFormat?: 'TEXT' | 'IMAGE' | 'DOCUMENT' | 'VIDEO' | null;
  headerText?: string | null;
  footerText?: string | null;
  paramCount?: number;
  exampleParams?: string[];
  rejectedReason?: string | null;
}
