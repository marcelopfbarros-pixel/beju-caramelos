import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CrmPlaybookConfig,
  CrmPlaybookTriggerType,
  CrmProspectAttachment,
  CrmProspectTemplate,
  CrmProspeccaoConfig,
  CrmReguasConfig,
  CrmStageConfig,
  CrmWhatsAppCloudConfig,
  MetaHealthcheckUnitResult,
  MetaSyncedTemplate,
  MetaTemplateCategory,
  MetaTemplateMapping,
  StoreUnit,
} from '../types';
import { SupabaseService } from '../services/supabaseService';
import {
  ACCEPTED_PROSPECT_ATTACHMENT_ATTR,
  isImageAttachment,
} from '../utils/prospectAttachment';
import {
  CRM_WHATSAPP_CONFIG_KEY,
  DEFAULT_CRM_PLAYBOOKS,
  DEFAULT_CRM_PROSPECT_TEMPLATES,
  DEFAULT_CRM_PROSPECCAO_CONFIG,
  DEFAULT_CRM_REGUAS_CONFIG,
  DEFAULT_CRM_STAGES,
  DEFAULT_CRM_WHATSAPP_CONFIG,
  FIXED_STAGE_LOST,
  FIXED_STAGE_NEW,
  FIXED_STAGE_WON,
  normalizeCrmProspeccaoConfig,
  normalizeCrmWhatsAppConfig,
} from '../utils/crmEngine';
import { CurrencyInput, formatCurrencyBR } from './CurrencyInput';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  FileText,
  Layers,
  Loader2,
  MessageCircle,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';

interface CrmConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  stages: CrmStageConfig[];
  reguasConfig: CrmReguasConfig;
  prospeccaoConfig?: CrmProspeccaoConfig;
  units?: StoreUnit[];
  whatsappConfig?: CrmWhatsAppCloudConfig;
  monthlyMarketingUsed?: number;
  initialTab?: 'PROSPECCAO' | 'ESTAGIOS' | 'REGUAS' | 'CANAL_WHATSAPP';
  leadCountByStage: Map<string, number>;
  onSaveStages: (stages: CrmStageConfig[], migrateFromStageKeys?: string[]) => void;
  onSaveReguas: (config: CrmReguasConfig) => void;
  onSaveProspeccao?: (config: CrmProspeccaoConfig) => void;
  onSaveWhatsAppConfig?: (config: CrmWhatsAppCloudConfig) => void;
}

const TRIGGER_LABELS: Record<CrmPlaybookTriggerType, string> = {
  ANTES_ENTREGA: 'Antes da Entrega (Lembrete)',
  POS_ENTREGA: 'Pós-Entrega (Avaliação)',
  SEGUNDA_COMPRA: '2ª Compra (após 1º pedido)',
  ANIVERSARIO: 'Aniversários & Datas Especiais',
  REATIVACAO: 'Reativação (dias sem comprar)',
  VIP: 'Clientes VIP',
  PERSONALIZADA: 'Campanha Personalizada',
};

const TEMPLATE_VARIABLES: Array<{ token: string; hint: string }> = [
  { token: '{primeiro_nome}', hint: 'Primeiro nome do cliente' },
  { token: '{cliente}', hint: 'Nome completo do cliente' },
  { token: '{ultimo_produto}', hint: 'Produto do pedido de referência' },
  { token: '{unidade}', hint: 'Unidade onde foi feito o pedido' },
  { token: '{endereco_unidade}', hint: 'Endereço da unidade do pedido' },
  { token: '{data_entrega}', hint: 'Data da entrega do pedido' },
  { token: '{total_gasto}', hint: 'Total gasto pelo cliente' },
  { token: '{qtd_pedidos}', hint: 'Quantidade de pedidos do cliente' },
  { token: '{link_cardapio}', hint: 'Link rastreado do Cardápio Digital' },
  { token: '{data_especial}', hint: 'Nome da data comemorativa' },
];

const PROSPECT_TEMPLATE_VARIABLES = [
  '{primeiro_nome}',
  '{cliente}',
  '{link_cardapio}',
  '{link_anexo}',
];

export const CrmConfigModal: React.FC<CrmConfigModalProps> = ({
  isOpen,
  onClose,
  stages,
  reguasConfig,
  prospeccaoConfig,
  units = [],
  whatsappConfig,
  monthlyMarketingUsed = 0,
  initialTab = 'PROSPECCAO',
  leadCountByStage,
  onSaveStages,
  onSaveReguas,
  onSaveProspeccao,
  onSaveWhatsAppConfig,
}) => {
  const [activeTab, setActiveTab] = useState<'ESTAGIOS' | 'REGUAS' | 'PROSPECCAO' | 'CANAL_WHATSAPP'>(initialTab);
  const [draftStages, setDraftStages] = useState<CrmStageConfig[]>([]);
  const [draftReguas, setDraftReguas] = useState<CrmReguasConfig>(DEFAULT_CRM_REGUAS_CONFIG);
  const [draftProsp, setDraftProsp] = useState<CrmProspeccaoConfig>(DEFAULT_CRM_PROSPECCAO_CONFIG);
  const [draftWhatsApp, setDraftWhatsApp] = useState<CrmWhatsAppCloudConfig>(DEFAULT_CRM_WHATSAPP_CONFIG);
  const [liveMarketingUsed, setLiveMarketingUsed] = useState<number>(monthlyMarketingUsed);
  const [prospApiCostConfirmed, setProspApiCostConfirmed] = useState<boolean>(false);
  const [healthcheckLoading, setHealthcheckLoading] = useState(false);
  const [healthcheckResults, setHealthcheckResults] = useState<Record<string, MetaHealthcheckUnitResult>>({});
  const [healthcheckMessage, setHealthcheckMessage] = useState<string | null>(null);
  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [syncTemplatesMessage, setSyncTemplatesMessage] = useState<string | null>(null);
  const [syncedMetaTemplates, setSyncedMetaTemplates] = useState<MetaSyncedTemplate[]>([]);
  const [metaTemplatesLoadedOnce, setMetaTemplatesLoadedOnce] = useState(false);
  const [editingMetaTemplate, setEditingMetaTemplate] = useState<{
    triggerKey?: string | null;
    templateId?: string | null;
    existingStatus?: string | null;
    name: string;
    language: string;
    category: MetaTemplateCategory;
    headerText: string;
    bodyText: string;
    footerText: string;
    exampleParams: string[];
  } | null>(null);
  const [submittingMetaTemplate, setSubmittingMetaTemplate] = useState(false);
  const [deletingMetaTemplateName, setDeletingMetaTemplateName] = useState<string | null>(null);
  const [metaTemplateEditorFeedback, setMetaTemplateEditorFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const metaBodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [migrateKeys, setMigrateKeys] = useState<Set<string>>(() => new Set());
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>('');
  const [selectedProspectTplId, setSelectedProspectTplId] = useState<string>('');
  const [uploadingTemplateFile, setUploadingTemplateFile] = useState(false);
  const [templateFileError, setTemplateFileError] = useState<string | null>(null);
  const templateFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setDraftStages(stages.map(s => ({ ...s })).sort((a, b) => a.order - b.order));
    setDraftReguas({
      ...reguasConfig,
      playbooks: reguasConfig.playbooks.map(p => ({ ...p })),
    });
    const normProsp = normalizeCrmProspeccaoConfig(prospeccaoConfig);
    setDraftProsp(normProsp);
    const normWa = normalizeCrmWhatsAppConfig(whatsappConfig);
    setDraftWhatsApp(normWa);
    setLiveMarketingUsed(monthlyMarketingUsed);
    setProspApiCostConfirmed(normWa.defaultProspectQueueMode === 'API');
    setHealthcheckMessage(null);
    setSyncTemplatesMessage(null);
    setMetaTemplatesLoadedOnce(false);
    setEditingMetaTemplate(null);
    setMetaTemplateEditorFeedback(null);
    setCopiedWebhook(false);
    setMigrateKeys(new Set());
    setSelectedPlaybookId(reguasConfig.playbooks[0]?.id || '');
    setSelectedProspectTplId(normProsp.templates[0]?.id || '');
  }, [isOpen, initialTab, stages, reguasConfig, prospeccaoConfig, whatsappConfig, monthlyMarketingUsed]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const applySyncedMetaToMapping = useCallback(
    (mapping: MetaTemplateMapping, match: MetaSyncedTemplate, nowIso: string): MetaTemplateMapping => {
      const nextCategory: MetaTemplateCategory =
        match.category === 'UTILITY' ? 'UTILITY' : 'MARKETING';
      let nextParams = mapping.params;
      if (typeof match.paramCount === 'number') {
        if (match.paramCount === 0) {
          nextParams = [];
        } else {
          const fallbackTokens = ['primeiro_nome', 'link_cardapio', 'unidade'];
          nextParams = Array.from(
            { length: match.paramCount },
            (_, idx) => mapping.params[idx] || fallbackTokens[idx] || 'primeiro_nome'
          );
        }
      }
      return {
        ...mapping,
        language: match.language || mapping.language || 'pt_BR',
        category: nextCategory,
        params: nextParams,
        status: match.status,
        lastSyncedAt: nowIso,
      };
    },
    []
  );

  const handleSyncMetaTemplates = useCallback(async () => {
    setSyncingTemplates(true);
    setSyncTemplatesMessage(null);
    try {
      const res = await SupabaseService.syncMetaTemplates();
      if (!res.ok) {
        setSyncTemplatesMessage(res.message || 'Não foi possível sincronizar modelos da WABA.');
        return;
      }
      const synced = res.templates || [];
      setSyncedMetaTemplates(synced);
      const nowIso = new Date().toISOString();
      setDraftWhatsApp(prev => {
        const nextTemplates = { ...prev.metaTemplates };
        for (const [k, mapping] of Object.entries(nextTemplates)) {
          const match = synced.find(t => t.name === mapping.name);
          if (match) {
            nextTemplates[k] = applySyncedMetaToMapping(mapping, match, nowIso);
          }
        }
        return { ...prev, metaTemplates: nextTemplates };
      });
      if (typeof res.marketingUsed === 'number') {
        setLiveMarketingUsed(res.marketingUsed);
      }
      setSyncTemplatesMessage(`${synced.length} modelo(s) consultados na WABA Meta.`);
    } catch (err: any) {
      setSyncTemplatesMessage(err?.message || 'Erro ao sincronizar modelos Meta.');
    } finally {
      setSyncingTemplates(false);
    }
  }, [applySyncedMetaToMapping]);

  useEffect(() => {
    if (
      !isOpen ||
      activeTab !== 'CANAL_WHATSAPP' ||
      draftWhatsApp.transportMode !== 'CLOUD_API' ||
      metaTemplatesLoadedOnce
    ) {
      return;
    }
    setMetaTemplatesLoadedOnce(true);
    void handleSyncMetaTemplates();
  }, [isOpen, activeTab, draftWhatsApp.transportMode, metaTemplatesLoadedOnce, handleSyncMetaTemplates]);

  const metaEditorAnalysis = useMemo(() => {
    if (!editingMetaTemplate) {
      return { maxParam: 0, errors: [] as string[], previewBody: '' };
    }
    const body = editingMetaTemplate.bodyText.trim();
    const errors: string[] = [];
    if (!body) {
      errors.push('Digite o texto da mensagem.');
    } else {
      if (/^\{\{\d+\}\}/.test(body) || /\{\{\d+\}\}$/.test(body)) {
        errors.push('O texto não pode começar nem terminar com uma variável ({{1}}, {{2}}).');
      }
    }
    const found = new Set<number>();
    let maxParam = 0;
    const re = /\{\{(\d+)\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(body)) !== null) {
      const idx = Number(m[1]);
      if (!Number.isFinite(idx) || idx < 1) {
        errors.push('Variáveis devem iniciar em {{1}}.');
      } else {
        found.add(idx);
        if (idx > maxParam) maxParam = idx;
      }
    }
    for (let i = 1; i <= maxParam; i++) {
      if (!found.has(i)) {
        errors.push(`Sequência inválida: falta {{${i}}} antes de {{${maxParam}}}.`);
      }
    }
    if (!editingMetaTemplate.templateId && !editingMetaTemplate.name.trim()) {
      errors.push('Informe o nome do modelo.');
    }
    const previewBody = body.replace(/\{\{(\d+)\}\}/g, (_, nStr) => {
      const idx = Number(nStr) - 1;
      const val = editingMetaTemplate.exampleParams[idx]?.trim();
      return val || `[Exemplo ${nStr}]`;
    });
    return { maxParam, errors, previewBody };
  }, [editingMetaTemplate]);

  if (!isOpen) return null;

  const handleAddStage = () => {
    const customIndex = draftStages.length + 1;
    const key = `ETAPA_${Date.now().toString(36).toUpperCase()}`;
    const wonIdx = draftStages.findIndex(s => s.key === FIXED_STAGE_WON);
    const insertIdx = wonIdx >= 0 ? wonIdx : draftStages.length;
    const next = [...draftStages];
    next.splice(insertIdx, 0, {
      key,
      label: `Nova Etapa ${customIndex}`,
      probability: 50,
      active: true,
      order: insertIdx + 1,
    });
    setDraftStages(next.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const handleToggleStageActive = (stage: CrmStageConfig) => {
    if (stage.isFixedAnchor) return;
    const openCount = leadCountByStage.get(stage.key) || 0;
    if (stage.active && openCount > 0) {
      const ok = confirm(
        `Existem ${openCount} oportunidade(s) em "${stage.label}". Ao desativar, elas serão movidas com segurança para "Contato". Deseja continuar?`
      );
      if (!ok) return;
      setMigrateKeys(prev => new Set(prev).add(stage.key));
    }
    setDraftStages(prev =>
      prev.map(s => (s.key === stage.key ? { ...s, active: !s.active } : s))
    );
  };

  const handleDeleteStage = (stage: CrmStageConfig) => {
    if (stage.isFixedAnchor || stage.isLostStage) return;
    const openCount = leadCountByStage.get(stage.key) || 0;
    if (openCount > 0) {
      const ok = confirm(
        `Existem ${openCount} oportunidade(s) em "${stage.label}". Ao excluir esta etapa, elas serão movidas para "Contato". Deseja continuar?`
      );
      if (!ok) return;
      setMigrateKeys(prev => new Set(prev).add(stage.key));
    }
    setDraftStages(prev =>
      prev
        .filter(s => s.key !== stage.key)
        .map((s, idx) => ({ ...s, order: idx + 1 }))
    );
  };

  const isMovableStage = (stage: CrmStageConfig) =>
    !stage.isFixedAnchor &&
    !stage.isLostStage &&
    stage.key !== FIXED_STAGE_NEW &&
    stage.key !== FIXED_STAGE_WON &&
    stage.key !== FIXED_STAGE_LOST;

  const handleMoveStage = (stageKey: string, direction: -1 | 1) => {
    setDraftStages(prev => {
      const idx = prev.findIndex(s => s.key === stageKey);
      if (idx < 0 || !isMovableStage(prev[idx])) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.length || !isMovableStage(prev[targetIdx])) {
        return prev;
      }
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = temp;
      return next.map((s, i) => ({ ...s, order: i + 1 }));
    });
  };

  const handleAddPlaybook = () => {
    const id = `CUSTOM_${Date.now().toString(36).toUpperCase()}`;
    const newPb: CrmPlaybookConfig = {
      id,
      nome: 'Nova Regra Personalizada',
      triggerType: 'PERSONALIZADA',
      triggerDays: 20,
      campanhaCodigo: `CRM_${draftReguas.playbooks.length + 1}`,
      template:
        'Olá, {primeiro_nome}! Temos uma novidade especial na Beju Caramelos para você: {link_cardapio}',
      active: true,
      isSystem: false,
    };
    setDraftReguas(prev => ({
      ...prev,
      playbooks: [...prev.playbooks, newPb],
    }));
    setSelectedPlaybookId(id);
  };

  const handleDeletePlaybook = (pb: CrmPlaybookConfig) => {
    if (draftReguas.playbooks.length <= 1) {
      alert('Mantenha pelo menos uma regra configurada.');
      return;
    }
    if (!confirm(`Excluir a regra "${pb.nome}"? O histórico de mensagens já enviadas será preservado.`)) {
      return;
    }
    const remaining = draftReguas.playbooks.filter(p => p.id !== pb.id);
    setDraftReguas(prev => ({ ...prev, playbooks: remaining }));
    if (selectedPlaybookId === pb.id) {
      setSelectedPlaybookId(remaining[0]?.id || '');
    }
  };

  const activePlaybook =
    draftReguas.playbooks.find(p => p.id === selectedPlaybookId) || draftReguas.playbooks[0];

  const updateActivePlaybook = (patch: Partial<CrmPlaybookConfig>) => {
    if (!activePlaybook) return;
    setDraftReguas(prev => ({
      ...prev,
      playbooks: prev.playbooks.map(p =>
        p.id === activePlaybook.id ? { ...p, ...patch } : p
      ),
    }));
  };

  const activeProspectTemplate =
    draftProsp.templates.find(t => t.id === selectedProspectTplId) || draftProsp.templates[0];

  const updateActiveProspectTemplate = (patch: Partial<CrmProspectTemplate>) => {
    if (!activeProspectTemplate) return;
    setDraftProsp(prev => ({
      ...prev,
      templates: prev.templates.map(t =>
        t.id === activeProspectTemplate.id ? { ...t, ...patch } : t
      ),
    }));
  };

  const handleAddProspectTemplate = () => {
    const id = `PROSP_CUSTOM_${Date.now()}`;
    const newTpl: CrmProspectTemplate = {
      id,
      nome: `Nova Mensagem ${draftProsp.templates.length + 1}`,
      campanhaCodigo: `CRM_PROSP_${draftProsp.templates.length + 1}`,
      mensagem:
        'Olá, {primeiro_nome}! Aqui é da *Beju Caramelos* 🍬 Conheça nossos doces artesanais e monte seu pedido: {link_cardapio}',
      active: true,
    };
    setDraftProsp(prev => ({ ...prev, templates: [...prev.templates, newTpl] }));
    setSelectedProspectTplId(id);
  };

  const handleDeleteProspectTemplate = (tpl: CrmProspectTemplate) => {
    if (draftProsp.templates.length <= 1) {
      alert('Mantenha pelo menos um modelo de mensagem de prospecção.');
      return;
    }
    if (!confirm(`Excluir o modelo "${tpl.nome}"?`)) return;
    const remaining = draftProsp.templates.filter(t => t.id !== tpl.id);
    setDraftProsp(prev => ({ ...prev, templates: remaining }));
    if (selectedProspectTplId === tpl.id) {
      setSelectedProspectTplId(remaining[0]?.id || '');
    }
  };

  const handleUploadTemplateAttachment = async (file?: File | null) => {
    if (!file || !activeProspectTemplate) return;
    setTemplateFileError(null);
    setUploadingTemplateFile(true);
    try {
      const uploaded: CrmProspectAttachment = await SupabaseService.uploadCrmProspectAttachment(file);
      updateActiveProspectTemplate({
        anexo: {
          ...uploaded,
          incluirLinkNaMensagem: activeProspectTemplate.anexo?.incluirLinkNaMensagem !== false,
        },
      });
    } catch (err: any) {
      setTemplateFileError(err?.message || 'Falha ao enviar arquivo.');
    } finally {
      setUploadingTemplateFile(false);
      if (templateFileInputRef.current) templateFileInputRef.current.value = '';
    }
  };

  const handleSaveAll = () => {
    if (
      draftWhatsApp.transportMode === 'CLOUD_API' &&
      draftWhatsApp.enableApiProspectingQueue &&
      draftWhatsApp.defaultProspectQueueMode === 'API' &&
      !prospApiCostConfirmed
    ) {
      setActiveTab('CANAL_WHATSAPP');
      alert('Marque a confirmação de tarifa Meta para lotes de prospecção em modo API antes de salvar.');
      return;
    }

    const cleanedStages = draftStages.map((s, idx) => ({
      ...s,
      label: s.label.trim() || s.key,
      order: idx + 1,
    }));
    onSaveStages(cleanedStages, Array.from(migrateKeys));
    onSaveReguas({
      ...draftReguas,
      playbooks: draftReguas.playbooks.map(p => ({
        ...p,
        nome: p.nome.trim() || p.campanhaCodigo,
        campanhaCodigo: p.campanhaCodigo.trim().toUpperCase() || p.id,
      })),
    });
    onSaveProspeccao?.(normalizeCrmProspeccaoConfig(draftProsp));
    onSaveWhatsAppConfig?.(normalizeCrmWhatsAppConfig(draftWhatsApp));
    onClose();
  };

  const handleRunHealthcheck = async () => {
    setHealthcheckLoading(true);
    setHealthcheckMessage(null);
    try {
      const normalized = normalizeCrmWhatsAppConfig(draftWhatsApp);
      if (SupabaseService.isConfigured()) {
        await SupabaseService.saveAppConfig(CRM_WHATSAPP_CONFIG_KEY, normalized);
      }
      const res = await SupabaseService.runMetaHealthcheck();
      const byUnit: Record<string, MetaHealthcheckUnitResult> = {};
      for (const r of res.results || []) {
        byUnit[r.unidadeId] = r;
      }
      setHealthcheckResults(byUnit);
      if (res.ok) {
        if (res.wabaSubscription?.ok) {
          setHealthcheckMessage(
            'Conexão Meta Graph API v22.0 verificada e WABA inscrita para webhooks com sucesso!'
          );
        } else if (res.wabaSubscription && !res.wabaSubscription.ok) {
          setHealthcheckMessage(
            `Conexão Meta verificada, mas falha ao inscrever WABA no webhook: ${
              res.wabaSubscription.error || 'erro desconhecido'
            }`
          );
        } else {
          setHealthcheckMessage('Conexão Meta Graph API v22.0 verificada com sucesso!');
        }
      } else {
        setHealthcheckMessage(res.message || 'Alguns números retornaram aviso/erro na Meta.');
      }
    } catch (err: any) {
      setHealthcheckMessage(err?.message || 'Erro ao testar conexão com a Meta.');
    } finally {
      setHealthcheckLoading(false);
    }
  };

  const openMetaTemplateEditor = (params: {
    triggerKey?: string;
    existing?: MetaSyncedTemplate;
    defaultName?: string;
    defaultCategory?: MetaTemplateCategory;
    defaultLanguage?: string;
  }) => {
    setMetaTemplateEditorFeedback(null);
    if (params.existing) {
      const ex = params.existing;
      const pCount = ex.paramCount || 0;
      const samples = Array.from({ length: pCount }, (_, i) => ex.exampleParams?.[i] || '');
      setEditingMetaTemplate({
        triggerKey: params.triggerKey || null,
        templateId: ex.id || null,
        existingStatus: ex.status || null,
        name: ex.name,
        language: ex.language || 'pt_BR',
        category: ex.category === 'UTILITY' ? 'UTILITY' : 'MARKETING',
        headerText: ex.headerText || '',
        bodyText: ex.bodyText || '',
        footerText: ex.footerText || '',
        exampleParams: samples,
      });
      return;
    }

    const starterByTrigger: Record<
      string,
      { bodyText: string; examples: string[]; category: MetaTemplateCategory }
    > = {
      pre_entrega: {
        category: 'UTILITY',
        bodyText:
          'Olá {{1}}! Seu pedido da Beju Caramelos está confirmado para {{2}} na unidade {{3}}. Qualquer dúvida, estamos à disposição!',
        examples: ['Maria', '21/12/2026', 'Horto'],
      },
      pos_entrega: {
        category: 'UTILITY',
        bodyText:
          'Olá {{1}}! Esperamos que tenha adorado {{2}} da Beju Caramelos. Conte sempre com a gente!',
        examples: ['Maria', 'Caramelo Tradicional 200g'],
      },
      aniversario: {
        category: 'MARKETING',
        bodyText:
          'Feliz aniversário, {{1}}! Que seu dia seja muito doce. Confira nosso cardápio especial da Beju Caramelos: {{2}} — esperamos você!',
        examples: ['Maria', 'https://juju-delivery-app.netlify.app/?cardapio=1'],
      },
      reativacao: {
        category: 'MARKETING',
        bodyText:
          'Olá {{1}}! Sentimos sua falta na Beju Caramelos. Que tal pedir {{2}} novamente? Acesse nosso cardápio: {{3}} — estamos te esperando!',
        examples: ['Maria', 'Caramelo de Café 200g', 'https://juju-delivery-app.netlify.app/?cardapio=1'],
      },
      prospeccao_inicial: {
        category: 'MARKETING',
        bodyText:
          'Olá {{1}}! Tudo bem? Conheça os caramelos artesanais da Beju Caramelos. Veja nosso cardápio atualizado aqui: {{2}} — qualquer dúvida, estamos por aqui!',
        examples: ['Maria', 'https://juju-delivery-app.netlify.app/?cardapio=1&campanha=PROSPECCAO'],
      },
    };
    const starter = params.triggerKey ? starterByTrigger[params.triggerKey] : undefined;
    setEditingMetaTemplate({
      triggerKey: params.triggerKey || null,
      templateId: null,
      existingStatus: null,
      name: params.defaultName || 'juju_novo_modelo_v1',
      language: params.defaultLanguage || 'pt_BR',
      category: starter?.category || params.defaultCategory || 'MARKETING',
      headerText: '',
      bodyText:
        starter?.bodyText ||
        'Olá {{1}}! Temos uma novidade especial da Beju Caramelos para você. Qualquer dúvida, estamos por aqui!',
      footerText: '',
      exampleParams: starter?.examples || ['Maria'],
    });
  };

  const handleInsertMetaEditorVar = (varIndex: number) => {
    if (!editingMetaTemplate) return;
    const token = `{{${varIndex}}}`;
    const ta = metaBodyTextareaRef.current;
    if (ta && typeof ta.selectionStart === 'number') {
      const start = ta.selectionStart;
      const end = ta.selectionEnd ?? start;
      const nextBody =
        editingMetaTemplate.bodyText.slice(0, start) +
        token +
        editingMetaTemplate.bodyText.slice(end);
      setEditingMetaTemplate(prev => (prev ? { ...prev, bodyText: nextBody } : prev));
      window.requestAnimationFrame(() => {
        ta.focus();
        const pos = start + token.length;
        ta.setSelectionRange(pos, pos);
      });
    } else {
      setEditingMetaTemplate(prev =>
        prev ? { ...prev, bodyText: `${prev.bodyText} ${token}`.trim() } : prev
      );
    }
  };

  const handleSubmitMetaTemplate = async () => {
    if (!editingMetaTemplate || submittingMetaTemplate) return;
    if (metaEditorAnalysis.errors.length > 0) {
      setMetaTemplateEditorFeedback({
        type: 'err',
        text: metaEditorAnalysis.errors[0],
      });
      return;
    }

    setSubmittingMetaTemplate(true);
    setMetaTemplateEditorFeedback(null);
    try {
      const allowCategoryEdit =
        Boolean(editingMetaTemplate.templateId) &&
        (editingMetaTemplate.existingStatus || '').toUpperCase() !== 'APPROVED';
      const samples = Array.from(
        { length: metaEditorAnalysis.maxParam },
        (_, i) => editingMetaTemplate.exampleParams[i]?.trim() || `Exemplo ${i + 1}`
      );
      const res = await SupabaseService.upsertMetaTemplate({
        templateId: editingMetaTemplate.templateId || null,
        name: editingMetaTemplate.name,
        language: editingMetaTemplate.language,
        category: editingMetaTemplate.category,
        headerText: editingMetaTemplate.headerText.trim() || null,
        bodyText: editingMetaTemplate.bodyText.trim(),
        footerText: editingMetaTemplate.footerText.trim() || null,
        exampleParams: samples,
        allowCategoryEdit,
      });

      if (!res.ok) {
        setMetaTemplateEditorFeedback({
          type: 'err',
          text: res.message || 'Erro ao enviar modelo para análise da Meta.',
        });
        return;
      }

      const savedName = res.name || editingMetaTemplate.name;
      const savedStatus = res.status || 'PENDING';
      const tKey = editingMetaTemplate.triggerKey;
      if (tKey) {
        setDraftWhatsApp(prev => {
          const current = prev.metaTemplates[tKey];
          if (!current) return prev;
          return {
            ...prev,
            metaTemplates: {
              ...prev.metaTemplates,
              [tKey]: {
                ...current,
                name: savedName,
                category: editingMetaTemplate.category,
                language: editingMetaTemplate.language,
                status: savedStatus,
                lastSyncedAt: new Date().toISOString(),
              },
            },
          };
        });
      }

      setMetaTemplateEditorFeedback({
        type: 'ok',
        text: `Modelo "${savedName}" enviado para aprovação da Meta (status: ${savedStatus}).`,
      });
      setEditingMetaTemplate(null);
      await handleSyncMetaTemplates();
    } catch (err: any) {
      setMetaTemplateEditorFeedback({
        type: 'err',
        text: err?.message || 'Erro inesperado ao enviar modelo para a Meta.',
      });
    } finally {
      setSubmittingMetaTemplate(false);
    }
  };

  const handleDeleteMetaTemplate = async (tpl: MetaSyncedTemplate) => {
    if (deletingMetaTemplateName) return;
    const confirmed = window.confirm(
      `Excluir o modelo "${tpl.name}" na Meta WABA? Esta ação não pode ser desfeita.`
    );
    if (!confirmed) return;

    setDeletingMetaTemplateName(tpl.name);
    setMetaTemplateEditorFeedback(null);
    try {
      const res = await SupabaseService.deleteMetaTemplate({
        name: tpl.name,
        templateId: tpl.id,
      });
      if (!res.ok) {
        setMetaTemplateEditorFeedback({
          type: 'err',
          text: res.message || 'Erro ao excluir modelo na Meta.',
        });
        return;
      }
      setMetaTemplateEditorFeedback({
        type: 'ok',
        text: `Modelo "${tpl.name}" excluído da conta Meta.`,
      });
      await handleSyncMetaTemplates();
    } catch (err: any) {
      setMetaTemplateEditorFeedback({
        type: 'err',
        text: err?.message || 'Erro inesperado ao excluir modelo na Meta.',
      });
    } finally {
      setDeletingMetaTemplateName(null);
    }
  };

  const activeUnits = units.filter(u => u.ativo);
  const defaultUnitObj =
    activeUnits.find(u => u.id === draftWhatsApp.defaultUnitId) ||
    activeUnits.find(u => u.tipo === 'LOJA') ||
    activeUnits[0];
  const webhookUrl = `${String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')}/functions/v1/whatsapp-webhook`;

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Configurar CRM
            </h2>
            <p className="text-[11px] text-slate-500">
              Personalize modelos de Prospecção, etapas do Funil e regras de Pós-venda.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configuração do CRM"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-300 bg-slate-100 p-0.5 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('PROSPECCAO')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'PROSPECCAO'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Send className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Prospecção</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ESTAGIOS')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'ESTAGIOS'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Funil</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('REGUAS')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'REGUAS'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Pós-venda</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('CANAL_WHATSAPP')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'CANAL_WHATSAPP'
                  ? 'bg-brand-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Canal WhatsApp</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {activeTab === 'ESTAGIOS' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  As âncoras <strong>Contato</strong> e <strong>Fechado</strong> são fixas. Etapas intermediárias podem ser renomeadas, desativadas ou excluídas.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftStages(DEFAULT_CRM_STAGES.map(s => ({ ...s })))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Padrão</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddStage}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Novo Estágio</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {draftStages.map((stage, stageIdx) => {
                  const openCount = leadCountByStage.get(stage.key) || 0;
                  const isLockedAnchor = Boolean(stage.isFixedAnchor);
                  const isLost = Boolean(stage.isLostStage || stage.key === FIXED_STAGE_LOST);
                  const canMove = isMovableStage(stage);
                  const canMoveUp = canMove && stageIdx > 0 && isMovableStage(draftStages[stageIdx - 1]);
                  const canMoveDown = canMove && stageIdx < draftStages.length - 1 && isMovableStage(draftStages[stageIdx + 1]);
                  return (
                    <div
                      key={stage.key}
                      className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center gap-2.5 ${
                        stage.active ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="text-[10px] font-mono font-bold text-slate-500">
                            {stage.key}
                          </span>
                          {isLockedAnchor && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              Âncora Fixa
                            </span>
                          )}
                          {isLost && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-800">
                              Arquivo Perdido
                            </span>
                          )}
                          {openCount > 0 && (
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                              {openCount} op.
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          value={stage.label}
                          onChange={e =>
                            setDraftStages(prev =>
                              prev.map(s => (s.key === stage.key ? { ...s, label: e.target.value } : s))
                            )
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                        />
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="w-20">
                          <label className="text-[10px] font-mono text-slate-500 block">Prob %</label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={stage.key === FIXED_STAGE_WON || isLost}
                            value={stage.probability}
                            onChange={e =>
                              setDraftStages(prev =>
                                prev.map(s =>
                                  s.key === stage.key
                                    ? {
                                        ...s,
                                        probability: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                                      }
                                    : s
                                )
                              )
                            }
                            className="w-full px-2 py-1 text-xs font-mono font-bold bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
                          />
                        </div>

                        <button
                          type="button"
                          disabled={isLockedAnchor}
                          onClick={() => handleToggleStageActive(stage)}
                          className={`mt-4 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            stage.active
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                          }`}
                        >
                          {stage.active ? 'Ativo' : 'Inativo'}
                        </button>

                        {canMove && (
                          <div className="mt-4 inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={!canMoveUp}
                              onClick={() => handleMoveStage(stage.key, -1)}
                              title="Subir estágio"
                              aria-label={`Subir ${stage.label}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!canMoveDown}
                              onClick={() => handleMoveStage(stage.key, 1)}
                              title="Descer estágio"
                              aria-label={`Descer ${stage.label}`}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {!isLockedAnchor && !isLost && (
                          <button
                            type="button"
                            onClick={() => handleDeleteStage(stage)}
                            title="Excluir estágio"
                            aria-label={`Excluir ${stage.label}`}
                            className="mt-4 p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'REGUAS' && (
            <div className="space-y-4">
              {/* Global Parameters */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                  Parâmetros Globais de Retenção e Atribuição
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-end text-xs">
                  <div className="flex flex-col justify-end">
                    <label className="block font-semibold text-slate-700 mb-1">Pausa Anti-Spam (dias)</label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={draftReguas.cooldownDays}
                      onChange={e =>
                        setDraftReguas(prev => ({
                          ...prev,
                          cooldownDays: Math.max(1, Number(e.target.value) || 7),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label className="block font-semibold text-slate-700 mb-1">Pedidos p/ VIP</label>
                    <input
                      type="number"
                      min={2}
                      max={100}
                      value={draftReguas.vipMinOrders}
                      onChange={e =>
                        setDraftReguas(prev => ({
                          ...prev,
                          vipMinOrders: Math.max(2, Number(e.target.value) || 4),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label className="block font-semibold text-slate-700 mb-1">Total Gasto p/ VIP (R$)</label>
                    <CurrencyInput
                      value={draftReguas.vipMinRevenue}
                      onChangeValue={val =>
                        setDraftReguas(prev => ({ ...prev, vipMinRevenue: val }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div className="flex flex-col justify-end">
                    <label className="block font-semibold text-slate-700 mb-1">Janela Resultados (dias)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={draftReguas.attributionWindowDays}
                      onChange={e =>
                        setDraftReguas(prev => ({
                          ...prev,
                          attributionWindowDays: Math.max(1, Number(e.target.value) || 14),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Playbook Selector & Editor */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700">
                    Regras de Relacionamento ({draftReguas.playbooks.length})
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftReguas({
                          ...DEFAULT_CRM_REGUAS_CONFIG,
                          playbooks: DEFAULT_CRM_PLAYBOOKS.map(p => ({ ...p })),
                        });
                        setSelectedPlaybookId(DEFAULT_CRM_PLAYBOOKS[0]?.id || '');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Padrão</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddPlaybook}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Nova Regra</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] flex items-center">
                    <select
                      value={activePlaybook?.id || ''}
                      onChange={e => setSelectedPlaybookId(e.target.value)}
                      aria-label="Selecionar regra de relacionamento"
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 cursor-pointer focus:outline-none focus:border-brand-500"
                    >
                      {draftReguas.playbooks.map(pb => (
                        <option key={pb.id} value={pb.id}>
                          {pb.nome}{pb.active ? '' : ' (Inativa)'}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  {activePlaybook && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateActivePlaybook({ active: !activePlaybook.active })}
                        className={`h-9 px-3 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                          activePlaybook.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {activePlaybook.active ? 'Ativa' : 'Inativa'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePlaybook(activePlaybook)}
                        title="Excluir regra"
                        aria-label="Excluir regra"
                        className="h-9 w-9 flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {activePlaybook && (
                  <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-white space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <label className="block font-semibold text-slate-700 mb-1">Nome da Regra</label>
                        <input
                          type="text"
                          value={activePlaybook.nome}
                          onChange={e => updateActivePlaybook({ nome: e.target.value })}
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <label className="block font-semibold text-slate-700 mb-1">Gatilho</label>
                        <div className="relative flex items-center">
                          <select
                            value={activePlaybook.triggerType}
                            onChange={e =>
                              updateActivePlaybook({
                                triggerType: e.target.value as CrmPlaybookTriggerType,
                                isTransactional:
                                  e.target.value === 'POS_ENTREGA' ||
                                  e.target.value === 'ANTES_ENTREGA',
                              })
                            }
                            className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-2.5 pr-7 text-xs cursor-pointer focus:outline-none focus:border-brand-500"
                          >
                            {Object.entries(TRIGGER_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>
                      <div className="sm:col-span-4">
                        <label className="block font-semibold text-slate-700 mb-1">
                          {activePlaybook.triggerType === 'ANTES_ENTREGA'
                            ? 'Dias antes da entrega'
                            : activePlaybook.triggerType === 'POS_ENTREGA'
                            ? 'Dias após entrega'
                            : activePlaybook.triggerType === 'SEGUNDA_COMPRA'
                            ? 'Dias após 1º pedido'
                            : activePlaybook.triggerType === 'ANIVERSARIO'
                            ? 'Dias de antecedência'
                            : activePlaybook.triggerType === 'REATIVACAO'
                            ? 'Dias sem comprar'
                            : 'Intervalo (dias)'}
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={365}
                          value={activePlaybook.triggerDays}
                          onChange={e =>
                            updateActivePlaybook({ triggerDays: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-brand-500"
                        />
                      </div>
                      <div className="sm:col-span-8">
                        <label className="block font-semibold text-slate-700 mb-1">Código da Campanha</label>
                        <input
                          type="text"
                          value={activePlaybook.campanhaCodigo}
                          onChange={e =>
                            updateActivePlaybook({ campanhaCodigo: e.target.value.toUpperCase() })
                          }
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono uppercase focus:outline-none focus:border-brand-500"
                        />
                      </div>
                    </div>

                    {(activePlaybook.triggerType === 'POS_ENTREGA' ||
                      activePlaybook.triggerType === 'ANTES_ENTREGA') && (
                      <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>
                          {activePlaybook.triggerType === 'ANTES_ENTREGA'
                            ? 'Pré-entrega roda como atendimento transacional para pedidos agendados ainda não entregues (bloqueado apenas se o cliente marcar “Não Enviar Campanhas”).'
                            : 'Pós-entrega roda como atendimento transacional (bloqueado apenas se o cliente marcar “Não Enviar Campanhas”).'}
                        </span>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="block font-semibold text-slate-700">Mensagem no WhatsApp</label>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-500 mr-1">Inserir variável:</span>
                        {TEMPLATE_VARIABLES.map(v => (
                          <button
                            key={v.token}
                            type="button"
                            title={v.hint}
                            onClick={() =>
                              updateActivePlaybook({
                                template: `${activePlaybook.template}${activePlaybook.template ? ' ' : ''}${v.token}`,
                              })
                            }
                            className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 font-mono text-[10px] cursor-pointer"
                          >
                            {v.token}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={4}
                        value={activePlaybook.template}
                        onChange={e => updateActivePlaybook({ template: e.target.value })}
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-sans text-xs leading-relaxed focus:outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'PROSPECCAO' && (
            <div className="space-y-4">
              {/* Guardrails */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Limites Padrão de Ritmo (Anti-Bloqueio)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Valores sugeridos ao agendar lotes de prospecção no WhatsApp.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftProsp({
                        ...DEFAULT_CRM_PROSPECCAO_CONFIG,
                        templates: DEFAULT_CRM_PROSPECT_TEMPLATES.map(t => ({ ...t })),
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restaurar Padrão</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Máx. / Dia
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={draftProsp.dailyCap}
                      onChange={e =>
                        setDraftProsp(prev => ({
                          ...prev,
                          dailyCap: Math.max(1, Number(e.target.value) || 20),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Início Janela
                    </label>
                    <input
                      type="time"
                      value={draftProsp.windowStartHHmm}
                      onChange={e =>
                        setDraftProsp(prev => ({ ...prev, windowStartHHmm: e.target.value || '09:00' }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Fim Janela
                    </label>
                    <input
                      type="time"
                      value={draftProsp.windowEndHHmm}
                      onChange={e =>
                        setDraftProsp(prev => ({ ...prev, windowEndHHmm: e.target.value || '18:00' }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Intervalo Mín. (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={draftProsp.minIntervalMin}
                      onChange={e =>
                        setDraftProsp(prev => ({
                          ...prev,
                          minIntervalMin: Math.max(1, Number(e.target.value) || 5),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                      Intervalo Máx. (min)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={360}
                      value={draftProsp.maxIntervalMin}
                      onChange={e =>
                        setDraftProsp(prev => ({
                          ...prev,
                          maxIntervalMin: Math.max(prev.minIntervalMin, Number(e.target.value) || 15),
                        }))
                      }
                      className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Prospect First-Contact Templates */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Modelos de 1º Contato (Prospecção)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Mensagens prontas para escolher ou rotacionar ao abordar novos contatos.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddProspectTemplate}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nova Mensagem</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <select
                      value={activeProspectTemplate?.id || ''}
                      onChange={e => setSelectedProspectTplId(e.target.value)}
                      className="w-full h-9 appearance-none bg-white border border-slate-300 rounded-lg pl-3 pr-8 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      {draftProsp.templates.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.active ? '● ' : '○ '}
                          {t.nome} ({t.campanhaCodigo})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  {activeProspectTemplate && draftProsp.templates.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProspectTemplate(activeProspectTemplate)}
                      title="Excluir modelo selecionado"
                      className="h-9 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Excluir</span>
                    </button>
                  )}
                </div>

                {activeProspectTemplate && (
                  <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Nome do Modelo</label>
                        <input
                          type="text"
                          value={activeProspectTemplate.nome}
                          onChange={e => updateActiveProspectTemplate({ nome: e.target.value })}
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Código Campanha (UTM)</label>
                        <input
                          type="text"
                          value={activeProspectTemplate.campanhaCodigo}
                          onChange={e =>
                            updateActiveProspectTemplate({
                              campanhaCodigo: e.target.value.toUpperCase().replace(/\s+/g, '_'),
                            })
                          }
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg font-mono uppercase"
                        />
                      </div>
                      <div className="flex items-end">
                        <label className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer w-full">
                          <input
                            type="checkbox"
                            checked={activeProspectTemplate.active}
                            onChange={e => updateActiveProspectTemplate({ active: e.target.checked })}
                            className="rounded border-slate-300 text-emerald-600"
                          />
                          <span className="font-semibold text-slate-700">Modelo ativo</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block font-semibold text-slate-700">Mensagem no WhatsApp</label>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-semibold text-slate-500 mr-1">Inserir variável:</span>
                        {PROSPECT_TEMPLATE_VARIABLES.map(v => (
                          <button
                            key={v}
                            type="button"
                            onClick={() =>
                              updateActiveProspectTemplate({
                                mensagem: `${activeProspectTemplate.mensagem}${
                                  activeProspectTemplate.mensagem ? ' ' : ''
                                }${v}`,
                              })
                            }
                            className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 border border-slate-200 font-mono text-[10px] cursor-pointer"
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={4}
                        value={activeProspectTemplate.mensagem}
                        onChange={e => updateActiveProspectTemplate({ mensagem: e.target.value })}
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-lg font-sans text-xs leading-relaxed focus:outline-none focus:border-brand-500"
                      />
                    </div>

                    {/* Template File Attachment */}
                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/80 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                            <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Arquivo Anexo do Modelo (PDF, Imagem ou Vídeo — máx. 15 MB)</span>
                          </span>
                          <p className="text-[10px] text-slate-500">
                            Sempre que usar este modelo, o anexo já vem carregado pronto para envio.
                          </p>
                        </div>
                        <div>
                          <input
                            ref={templateFileInputRef}
                            type="file"
                            accept={ACCEPTED_PROSPECT_ATTACHMENT_ATTR}
                            className="hidden"
                            onChange={e => void handleUploadTemplateAttachment(e.target.files?.[0])}
                          />
                          <button
                            type="button"
                            disabled={uploadingTemplateFile}
                            onClick={() => templateFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            {uploadingTemplateFile ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                            ) : (
                              <Paperclip className="w-3.5 h-3.5 text-emerald-600" />
                            )}
                            <span>
                              {uploadingTemplateFile
                                ? 'Enviando...'
                                : activeProspectTemplate.anexo
                                ? 'Trocar Arquivo'
                                : 'Anexar Arquivo'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {templateFileError && (
                        <p className="text-[11px] text-rose-700 font-semibold">{templateFileError}</p>
                      )}

                      {activeProspectTemplate.anexo && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200">
                          <div className="flex items-center gap-2 min-w-0">
                            {isImageAttachment(
                              activeProspectTemplate.anexo.mime,
                              activeProspectTemplate.anexo.nome
                            ) ? (
                              <img
                                src={activeProspectTemplate.anexo.url}
                                alt={activeProspectTemplate.anexo.nome}
                                className="w-10 h-10 rounded object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                                <FileText className="w-4 h-4 text-emerald-700" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate max-w-[260px]">
                                {activeProspectTemplate.anexo.nome}
                              </p>
                              <a
                                href={activeProspectTemplate.anexo.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] text-sky-700 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Visualizar arquivo</span>
                              </a>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeProspectTemplate.anexo.incluirLinkNaMensagem !== false}
                                onChange={e =>
                                  updateActiveProspectTemplate({
                                    anexo: {
                                      ...activeProspectTemplate.anexo!,
                                      incluirLinkNaMensagem: e.target.checked,
                                    },
                                  })
                                }
                                className="rounded border-slate-300 text-emerald-600"
                              />
                              <span>Incluir link na mensagem</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => updateActiveProspectTemplate({ anexo: undefined })}
                              className="px-2 py-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold cursor-pointer"
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'CANAL_WHATSAPP' && (
            <div className="space-y-4">
              {/* 1. Modo de Operação */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    1. Modo de Operação
                  </h3>
                  <span
                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                      draftWhatsApp.transportMode === 'CLOUD_API'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {draftWhatsApp.transportMode === 'CLOUD_API' ? 'API Oficial Ativa' : 'Modo Manual Ativo'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`cursor-pointer rounded-xl p-3.5 flex items-start gap-2.5 transition-colors bg-slate-50/70 ${
                      draftWhatsApp.transportMode === 'MANUAL_WA_ME'
                        ? 'border-2 border-brand-600'
                        : 'border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="wa_transport_mode"
                      checked={draftWhatsApp.transportMode === 'MANUAL_WA_ME'}
                      onChange={() =>
                        setDraftWhatsApp(prev => ({ ...prev, transportMode: 'MANUAL_WA_ME' }))
                      }
                      className="mt-0.5 accent-brand-600"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">Modo Manual</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Custo R$ 0,00. Abre o WhatsApp Web/App com link pronto para envio assistido.
                      </p>
                    </div>
                  </label>
                  <label
                    className={`cursor-pointer rounded-xl p-3.5 flex items-start gap-2.5 transition-colors bg-slate-50/70 ${
                      draftWhatsApp.transportMode === 'CLOUD_API'
                        ? 'border-2 border-brand-600'
                        : 'border border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="wa_transport_mode"
                      checked={draftWhatsApp.transportMode === 'CLOUD_API'}
                      onChange={() =>
                        setDraftWhatsApp(prev => ({ ...prev, transportMode: 'CLOUD_API' }))
                      }
                      className="mt-0.5 accent-brand-600"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">API Oficial Meta</div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Envio direto, histórico em tempo real, mídias, recibos e espelho do celular.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* 2. Mapeamento Híbrido por Loja */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      2. Mapeamento Híbrido por Loja (empresas_unidades)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Configure o Meta Phone Number ID de cada unidade. Unidades deixadas em branco usam o número padrão selecionado.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={healthcheckLoading}
                    onClick={() => void handleRunHealthcheck()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-brand-600 hover:bg-brand-700 text-white disabled:opacity-50 cursor-pointer"
                  >
                    {healthcheckLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Activity className="w-3.5 h-3.5" />
                    )}
                    <span>Testar Conexão Meta</span>
                  </button>
                </div>

                {healthcheckMessage && (
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800">
                    {healthcheckMessage}
                  </div>
                )}

                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Regra Coexistence (13 dias):</strong> cada celular conectado deve abrir o app WhatsApp Business ao menos 1x a cada 13 dias.
                  </span>
                </div>

                <div className="overflow-x-auto max-w-full">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Unidade / Loja</th>
                        <th className="py-2 pr-3 font-semibold">Meta Phone Number ID</th>
                        <th className="py-2 pr-3 font-semibold">Padrão</th>
                        <th className="py-2 font-semibold">Status Meta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80">
                      {activeUnits.map(unit => {
                        const phoneId = draftWhatsApp.unitPhoneNumberIds[unit.id] || '';
                        const hasPhoneId = Boolean(phoneId.trim());
                        const isDefault = draftWhatsApp.defaultUnitId === unit.id;
                        const hc = healthcheckResults[unit.id];
                        return (
                          <tr key={unit.id}>
                            <td className="py-2 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                              {unit.nome}{' '}
                              <span className="text-[10px] font-mono text-slate-500">({unit.tipo})</span>
                            </td>
                            <td className="py-2 pr-3">
                              <input
                                type="text"
                                value={phoneId}
                                placeholder="Ex.: 492817364501928"
                                onChange={e => {
                                  const val = e.target.value;
                                  setDraftWhatsApp(prev => ({
                                    ...prev,
                                    unitPhoneNumberIds: {
                                      ...prev.unitPhoneNumberIds,
                                      [unit.id]: val,
                                    },
                                    ...(prev.defaultUnitId === unit.id
                                      ? { defaultPhoneNumberId: val.trim() || null }
                                      : {}),
                                  }));
                                }}
                                className="h-8 px-2 rounded border border-slate-300 bg-white text-xs font-mono w-full min-w-[160px]"
                              />
                            </td>
                            <td className="py-2 pr-3">
                              <input
                                type="radio"
                                name="wa_default_unit"
                                checked={isDefault}
                                onChange={() =>
                                  setDraftWhatsApp(prev => ({
                                    ...prev,
                                    defaultUnitId: unit.id,
                                    defaultPhoneNumberId:
                                      (prev.unitPhoneNumberIds[unit.id] || '').trim() || null,
                                  }))
                                }
                                className="accent-brand-600"
                              />
                            </td>
                            <td className="py-2 whitespace-nowrap">
                              {!hasPhoneId ? (
                                isDefault ? (
                                  <span className="text-xs text-amber-700 font-medium">Pendente de ID</span>
                                ) : (
                                  <span className="text-xs text-slate-400">Sem ID (usa padrão)</span>
                                )
                              ) : hc ? (
                                hc.ok ? (
                                  <span className="text-xs font-semibold text-emerald-700">
                                    {hc.displayPhoneNumber || 'Conectado'} • {hc.qualityRating || 'OK'}
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-rose-700">
                                    {hc.error || 'Erro'}
                                  </span>
                                )
                              ) : (
                                <span className="text-xs text-slate-400">Não testado</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Toggles + Teto Mensal MARKETING */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start justify-between gap-3 cursor-pointer">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">
                      Criar Oportunidade automática (desconhecidos)
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Desligado por padrão: usa botão + Oportunidade no Chat.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={draftWhatsApp.autoCreateLeadOnInbound}
                    onChange={e =>
                      setDraftWhatsApp(prev => ({
                        ...prev,
                        autoCreateLeadOnInbound: e.target.checked,
                      }))
                    }
                    className="mt-1 accent-brand-600 shrink-0"
                  />
                </label>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">
                      Teto Mensal MARKETING (Servidor)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={draftWhatsApp.monthlyMarketingLimit}
                      onChange={e =>
                        setDraftWhatsApp(prev => ({
                          ...prev,
                          monthlyMarketingLimit: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="h-8 w-20 px-2 rounded border border-slate-300 bg-white text-xs font-mono text-right"
                    />
                  </div>
                  <div className="w-full h-2 rounded-full bg-white overflow-hidden border border-slate-200">
                    <div
                      className="h-full bg-brand-600 transition-all"
                      style={{
                        width: `${
                          draftWhatsApp.monthlyMarketingLimit > 0
                            ? Math.min(
                                100,
                                Math.round((liveMarketingUsed / draftWhatsApp.monthlyMarketingLimit) * 100)
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                  <div className="text-xs text-slate-500">
                    {liveMarketingUsed} / {draftWhatsApp.monthlyMarketingLimit} usadas este mês (nunca bloqueia janela 24h nem UTILITY)
                  </div>
                </div>
              </div>

              {/* 3. Prospecção — Agendamento de Lote & Modo de Envio */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      3. Prospecção — Agendamento de Lote &amp; Modo de Envio
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Padrão Assistido (R$ 0,00), com opção de lote automático via API Meta.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftWhatsApp.enableApiProspectingQueue}
                      onChange={e =>
                        setDraftWhatsApp(prev => ({
                          ...prev,
                          enableApiProspectingQueue: e.target.checked,
                        }))
                      }
                      className="accent-brand-600"
                    />
                    <span>Permitir fila API</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setDraftWhatsApp(prev => ({ ...prev, defaultProspectQueueMode: 'ASSISTIDO' }))
                    }
                    className={`text-left rounded-xl bg-white p-3 space-y-1 cursor-pointer ${
                      draftWhatsApp.defaultProspectQueueMode !== 'API'
                        ? 'border-2 border-brand-600'
                        : 'border border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">Envio Assistido</span>
                      <span className="text-xs font-bold text-emerald-700">R$ 0,00</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Você clica em Enviar na fila e dispara manualmente no WhatsApp Web/App.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftWhatsApp(prev => ({ ...prev, defaultProspectQueueMode: 'API' }))
                    }
                    className={`text-left rounded-xl bg-white p-3 space-y-1 cursor-pointer ${
                      draftWhatsApp.defaultProspectQueueMode === 'API'
                        ? 'border-2 border-brand-600'
                        : 'border border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Envio Automático (API Meta)
                      </span>
                      <span className="text-xs font-semibold text-amber-700">Modelo MARKETING</span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Fila automática em horário comercial respeitando o Teto Mensal.
                    </p>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600">
                      Loja remetente padrão
                    </label>
                    <div className="relative h-9 flex items-center border border-slate-300 rounded-lg bg-white px-2.5">
                      <select
                        value={draftWhatsApp.defaultProspectSenderUnitId || ''}
                        onChange={e =>
                          setDraftWhatsApp(prev => ({
                            ...prev,
                            defaultProspectSenderUnitId: e.target.value || null,
                          }))
                        }
                        className="h-9 w-full appearance-none bg-transparent pr-6 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                      >
                        <option value="">Padrão ({defaultUnitObj?.nome || 'Automático'})</option>
                        {activeUnits.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.nome}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-600 flex items-center justify-between">
                      <span>Limite por lote</span>
                      <span className="font-mono font-bold text-slate-900">
                        {draftWhatsApp.defaultProspectBatchLimit || 30} contatos
                      </span>
                    </label>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={draftWhatsApp.defaultProspectBatchLimit || 30}
                      onChange={e =>
                        setDraftWhatsApp(prev => ({
                          ...prev,
                          defaultProspectBatchLimit: Number(e.target.value) || 30,
                        }))
                      }
                      className="w-full accent-brand-600 mt-2"
                    />
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 flex flex-col justify-center">
                    <span className="text-xs text-slate-500">Bloqueio automático LGPD</span>
                    <span className="text-xs font-bold text-rose-700">
                      Opt-outs nunca entram na fila
                    </span>
                  </div>
                </div>

                {draftWhatsApp.defaultProspectQueueMode === 'API' && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="text-xs space-y-1 text-amber-950">
                        <div className="font-bold">
                          Aviso de Cobrança Meta — Modelo MARKETING (
                          <span className="font-mono">
                            {draftWhatsApp.metaTemplates.prospeccao_inicial?.name || 'juju_prospeccao_v1'}
                          </span>
                          )
                        </div>
                        <p className="text-amber-900">
                          Disparo de {draftWhatsApp.defaultProspectBatchLimit || 30} mensagens fora da janela 24h terá cobrança estimada pela Meta entre R${' '}
                          {formatCurrencyBR((draftWhatsApp.defaultProspectBatchLimit || 30) * 0.3)} e R${' '}
                          {formatCurrencyBR((draftWhatsApp.defaultProspectBatchLimit || 30) * 0.42)}.
                        </p>
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-amber-950 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prospApiCostConfirmed}
                        onChange={e => setProspApiCostConfirmed(e.target.checked)}
                        className="accent-brand-600"
                      />
                      <span>
                        Estou ciente da tarifa por mensagem MARKETING da Meta para lotes marcados como API.
                      </span>
                    </label>
                  </div>
                )}
              </div>

              {/* 4. Modelos Aprovados na Meta */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      4. Modelos Aprovados na Meta (pt_BR)
                    </h3>
                    <span className="text-xs text-slate-500">
                      Sincronizados direto da WABA e compartilhados entre todas as lojas
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        openMetaTemplateEditor({
                          defaultName: 'juju_novo_modelo_v1',
                          defaultCategory: 'MARKETING',
                          defaultLanguage: 'pt_BR',
                        })
                      }
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Novo Modelo</span>
                    </button>
                    <button
                      type="button"
                      disabled={syncingTemplates}
                      onClick={() => void handleSyncMetaTemplates()}
                      className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {syncingTemplates ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>Sincronizar Modelos da Meta</span>
                    </button>
                  </div>
                </div>

                {syncTemplatesMessage && (
                  <p className="text-xs font-semibold text-emerald-800">{syncTemplatesMessage}</p>
                )}

                {metaTemplateEditorFeedback && (
                  <div
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
                      metaTemplateEditorFeedback.type === 'ok'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-rose-50 border-rose-300 text-rose-900'
                    }`}
                  >
                    <span>{metaTemplateEditorFeedback.text}</span>
                    <button
                      type="button"
                      onClick={() => setMetaTemplateEditorFeedback(null)}
                      aria-label="Fechar aviso do editor de modelo"
                      className="p-0.5 hover:opacity-75 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="overflow-x-auto max-w-full">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-left text-slate-500">
                        <th className="py-2 pr-3 font-semibold">Gatilho CRM</th>
                        <th className="py-2 pr-3 font-semibold">Nome do Modelo Meta</th>
                        <th className="py-2 pr-3 font-semibold">Categoria</th>
                        <th className="py-2 pr-3 font-semibold">Status na Meta</th>
                        <th className="py-2 font-semibold text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80">
                      {Object.entries(draftWhatsApp.metaTemplates).map(([key, tpl]) => {
                        const triggerLabels: Record<string, string> = {
                          pre_entrega: 'Pré-entrega',
                          pos_entrega: 'Pós-entrega',
                          aniversario: 'Aniversário',
                          reativacao: 'Reativação',
                          prospeccao_inicial: 'Prospecção',
                        };
                        const matchedSynced = syncedMetaTemplates.find(t => t.name === tpl.name);
                        const rawStatus = matchedSynced?.status || tpl.status || '';
                        const st = rawStatus.toUpperCase();
                        const stCls =
                          st === 'APPROVED' || st === 'APROVADO'
                            ? 'text-emerald-700'
                            : st === 'REJECTED' || st === 'REJEITADO'
                            ? 'text-rose-700'
                            : st === 'PENDING' || st === 'PENDENTE'
                            ? 'text-amber-700'
                            : 'text-slate-500';
                        const stLabel =
                          st === 'APPROVED'
                            ? 'APROVADO (Meta)'
                            : st === 'REJECTED'
                            ? 'REJEITADO (Meta)'
                            : st === 'PENDING'
                            ? 'PENDENTE (Meta)'
                            : rawStatus || 'Não sincronizado';
                        const isPendingReview = st === 'PENDING';
                        return (
                          <tr key={key}>
                            <td className="py-2 pr-3 font-semibold text-slate-900 whitespace-nowrap">
                              {triggerLabels[key] || key}
                            </td>
                            <td className="py-2 pr-3">
                              <input
                                type="text"
                                value={tpl.name}
                                onChange={e => {
                                  const nextName = e.target.value;
                                  const exactMatch = syncedMetaTemplates.find(
                                    t => t.name === nextName.trim()
                                  );
                                  setDraftWhatsApp(prev => {
                                    const baseMapping: MetaTemplateMapping = {
                                      ...tpl,
                                      name: nextName,
                                    };
                                    const updatedMapping = exactMatch
                                      ? applySyncedMetaToMapping(
                                          baseMapping,
                                          exactMatch,
                                          new Date().toISOString()
                                        )
                                      : baseMapping;
                                    return {
                                      ...prev,
                                      metaTemplates: {
                                        ...prev.metaTemplates,
                                        [key]: updatedMapping,
                                      },
                                    };
                                  });
                                }}
                                className="h-8 px-2 rounded border border-slate-300 bg-white text-xs font-mono w-full min-w-[160px]"
                              />
                            </td>
                            <td
                              className={`py-2 pr-3 font-semibold whitespace-nowrap ${
                                tpl.category === 'UTILITY' ? 'text-emerald-700' : 'text-amber-700'
                              }`}
                            >
                              <span>{tpl.category}</span>
                              <span className="ml-1 text-[10px] font-mono text-slate-400">
                                · {tpl.language || 'pt_BR'}
                              </span>
                            </td>
                            <td className={`py-2 pr-3 font-bold whitespace-nowrap ${stCls}`}>{stLabel}</td>
                            <td className="py-2 text-right whitespace-nowrap">
                              {matchedSynced ? (
                                <button
                                  type="button"
                                  disabled={isPendingReview}
                                  onClick={() =>
                                    openMetaTemplateEditor({
                                      triggerKey: key,
                                      existing: matchedSynced,
                                    })
                                  }
                                  title={
                                    isPendingReview
                                      ? 'Modelo em análise na Meta (aguarde a revisão para editar)'
                                      : 'Editar texto e reenviar para aprovação da Meta'
                                  }
                                  className="h-7 px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-45 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Editar</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openMetaTemplateEditor({
                                      triggerKey: key,
                                      defaultName: tpl.name,
                                      defaultCategory: tpl.category,
                                      defaultLanguage: tpl.language,
                                    })
                                  }
                                  title="Criar este modelo na conta Meta e enviar para aprovação"
                                  className="h-7 px-2.5 rounded-md border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Criar na Meta</span>
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {editingMetaTemplate && (
                  <div className="rounded-xl border-2 border-emerald-400 bg-white p-3.5 space-y-3 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <div>
                        <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                          {editingMetaTemplate.templateId
                            ? `Editar Modelo Meta: ${editingMetaTemplate.name}`
                            : 'Novo Modelo para Aprovação da Meta'}
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          {editingMetaTemplate.templateId
                            ? 'Ao enviar, o modelo volta para análise da Meta (limite de 1 edição a cada 24h para modelos aprovados).'
                            : 'O modelo será criado na sua WABA e enviado para revisão automática da Meta.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEditingMetaTemplate(null)}
                        aria-label="Fechar editor de modelo"
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Nome (minúsculas e _)
                        </label>
                        <input
                          type="text"
                          value={editingMetaTemplate.name}
                          disabled={Boolean(editingMetaTemplate.templateId)}
                          onChange={e => {
                            const sanitized = e.target.value
                              .toLowerCase()
                              .replace(/[^a-z0-9_]/g, '_');
                            setEditingMetaTemplate(prev =>
                              prev ? { ...prev, name: sanitized } : prev
                            );
                          }}
                          placeholder="ex: juju_prospeccao_v1"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 text-xs font-mono text-slate-900"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700">Categoria</label>
                        <div className="relative h-9 flex items-center border border-slate-300 rounded-lg bg-white px-2.5">
                          <select
                            value={editingMetaTemplate.category}
                            disabled={
                              Boolean(editingMetaTemplate.templateId) &&
                              (editingMetaTemplate.existingStatus || '').toUpperCase() === 'APPROVED'
                            }
                            onChange={e =>
                              setEditingMetaTemplate(prev =>
                                prev
                                  ? {
                                      ...prev,
                                      category: e.target.value === 'UTILITY' ? 'UTILITY' : 'MARKETING',
                                    }
                                  : prev
                              )
                            }
                            style={{
                              WebkitAppearance: 'none',
                              MozAppearance: 'none',
                              appearance: 'none',
                              backgroundImage: 'none',
                            }}
                            className="h-9 w-full appearance-none bg-transparent pr-6 text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer disabled:text-slate-500 disabled:cursor-not-allowed"
                          >
                            <option value="MARKETING">MARKETING (Prospecção / Promoções)</option>
                            <option value="UTILITY">UTILITY (Avisos de Pedido)</option>
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700">Idioma</label>
                        <input
                          type="text"
                          value={editingMetaTemplate.language}
                          disabled
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-slate-100 text-xs font-mono text-slate-600"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Cabeçalho de texto (opcional, máx. 60)
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={editingMetaTemplate.headerText}
                          onChange={e =>
                            setEditingMetaTemplate(prev =>
                              prev ? { ...prev, headerText: e.target.value } : prev
                            )
                          }
                          placeholder="Ex.: Beju Caramelos"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Rodapé (opcional, máx. 60)
                        </label>
                        <input
                          type="text"
                          maxLength={60}
                          value={editingMetaTemplate.footerText}
                          onChange={e =>
                            setEditingMetaTemplate(prev =>
                              prev ? { ...prev, footerText: e.target.value } : prev
                            )
                          }
                          placeholder="Ex.: Responda SAIR para não receber novidades"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Texto da mensagem (use {'{{1}}'}, {'{{2}}'} para variáveis)
                        </label>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3].map(idx => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleInsertMetaEditorVar(idx)}
                              className="px-2 py-0.5 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-[10px] font-mono font-bold text-emerald-800 cursor-pointer"
                            >
                              + {`{{${idx}}}`}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        ref={metaBodyTextareaRef}
                        rows={3}
                        value={editingMetaTemplate.bodyText}
                        onChange={e =>
                          setEditingMetaTemplate(prev =>
                            prev ? { ...prev, bodyText: e.target.value } : prev
                          )
                        }
                        placeholder="Olá {{1}}! Confira nosso cardápio..."
                        className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    {metaEditorAnalysis.maxParam > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Array.from({ length: metaEditorAnalysis.maxParam }).map((_, idx) => (
                          <div key={`meta-sample-${idx}`} className="space-y-0.5">
                            <label className="text-[10px] font-semibold text-slate-600">
                              Exemplo para {`{{${idx + 1}}}`} (obrigatório para análise da Meta)
                            </label>
                            <input
                              type="text"
                              value={editingMetaTemplate.exampleParams[idx] || ''}
                              onChange={e => {
                                const val = e.target.value;
                                setEditingMetaTemplate(prev => {
                                  if (!prev) return prev;
                                  const next = [...prev.exampleParams];
                                  next[idx] = val;
                                  return { ...prev, exampleParams: next };
                                });
                              }}
                              placeholder={`Ex.: Exemplo ${idx + 1}`}
                              className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {metaEditorAnalysis.errors.length > 0 && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>{metaEditorAnalysis.errors[0]}</span>
                      </div>
                    )}

                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 space-y-1">
                      <span className="block text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                        Prévia da mensagem (com exemplos)
                      </span>
                      {editingMetaTemplate.headerText.trim() && (
                        <p className="text-xs font-bold text-slate-900 whitespace-pre-wrap">
                          {editingMetaTemplate.headerText.trim()}
                        </p>
                      )}
                      <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                        {metaEditorAnalysis.previewBody || '—'}
                      </p>
                      {editingMetaTemplate.footerText.trim() && (
                        <p className="text-[11px] text-slate-500 whitespace-pre-wrap">
                          {editingMetaTemplate.footerText.trim()}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingMetaTemplate(null)}
                        className="h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={submittingMetaTemplate || metaEditorAnalysis.errors.length > 0}
                        onClick={() => void handleSubmitMetaTemplate()}
                        className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        {submittingMetaTemplate ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Enviar para aprovação da Meta</span>
                      </button>
                    </div>
                  </div>
                )}

                {syncedMetaTemplates.length > 0 && (
                  <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                    <div className="text-[11px] font-bold text-slate-700">
                      Modelos sincronizados na conta Meta ({syncedMetaTemplates.length})
                    </div>
                    <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                      {syncedMetaTemplates.map(stItem => {
                        const statusUp = (stItem.status || '').toUpperCase();
                        const badgeCls =
                          statusUp === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : statusUp === 'REJECTED'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200';
                        const isPending = statusUp === 'PENDING';
                        return (
                          <div
                            key={`${stItem.id || stItem.name}-${stItem.language}`}
                            className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-bold text-slate-900">
                                  {stItem.name}
                                </span>
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                                  {stItem.language}
                                </span>
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-700 font-semibold text-[10px]">
                                  {stItem.category}
                                </span>
                                <span className={`px-1.5 py-0.2 rounded border font-bold text-[10px] ${badgeCls}`}>
                                  {stItem.status}
                                </span>
                              </div>
                              {stItem.rejectedReason && (
                                <p className="text-[10px] text-rose-700">
                                  Motivo Meta: {stItem.rejectedReason}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => openMetaTemplateEditor({ existing: stItem })}
                                title={
                                  isPending
                                    ? 'Aguarde a conclusão da análise pela Meta para editar'
                                    : 'Editar modelo na Meta'
                                }
                                className="h-7 px-2 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-45 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Editar</span>
                              </button>
                              <button
                                type="button"
                                disabled={deletingMetaTemplateName === stItem.name}
                                onClick={() => void handleDeleteMetaTemplate(stItem)}
                                title="Excluir modelo na Meta WABA"
                                aria-label={`Excluir modelo ${stItem.name}`}
                                className="h-7 w-7 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-45 text-rose-700 inline-flex items-center justify-center cursor-pointer"
                              >
                                {deletingMetaTemplateName === stItem.name ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Trash2 className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Webhook URL */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    URL do Webhook Meta (Edge Function)
                  </span>
                  <span className="text-xs text-slate-500">
                    Tokens ficam apenas nos Secrets do Supabase
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={webhookUrl}
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-700 min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(webhookUrl).then(() => {
                        setCopiedWebhook(true);
                        window.setTimeout(() => setCopiedWebhook(false), 2000);
                      });
                    }}
                    className="h-9 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedWebhook ? 'Copiado!' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Salvar Configurações do CRM</span>
          </button>
        </div>
      </div>
    </div>
  );
};
