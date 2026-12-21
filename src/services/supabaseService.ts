import { supabase, isSupabaseConfigured } from './supabaseClient';
import { normalizeAllowedScreens } from '../utils/permissions';
import { 
  StoreUnit, 
  Category, 
  DigitalMenu,
  Product, 
  Order, 
  StockItem, 
  StockMovement,
  UserProfile, 
  OrderStatus,
  ProductionOrder,
  ProductionShift,
  ProductionStatus,
  Customer,
  FinancialPaymentCategory,
  FinancialPaymentChannel,
  InvoiceStatus,
  OrderFinancialPaymentEntry,
  OrderFinancialRecord,
  ReconciliationPeriodLock,
  ReconciliationStatus,
  StatementAllocation,
  StatementEntryStatus,
  StatementFormat,
  StatementImportBatch,
  BankStatementEntry,
  ActivityNoticeEvent,
  ActivityNoticeType,
  ActivityNoticeSeverity,
  DeliveryFeeZone,
  PublicOrderTracking,
  DeliveryShift,
  PaymentMethod,
  PaymentStatus,
  BonificadoMotivo,
  CrmLead,
  CrmLeadOrigin,
  CrmLeadTemperature,
  CrmInteraction,
  CrmProspect,
  CrmProspectAttachment,
  CrmProspectStatus,
  CrmProspectQueueItem,
  CrmProspectQueueMode,
  CrmProspectQueueStatus,
  CrmSpecialDate,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppChannelMetrics,
  WhatsAppMessageDirection,
  WhatsAppMessageDeliveryStatus,
  MetaTemplateCategory,
  MetaHealthcheckUnitResult,
  MetaSyncedTemplate,
} from '../types';
import { MAX_PROSPECT_ATTACHMENT_BYTES } from '../utils/prospectAttachment';
import { decodePaymentInstructions, encodePaymentInstructions } from '../utils/paymentStatus';
import { extractLocalDateYyyyMmDd } from '../utils/deliveryTimeRange';

export class SupabaseService {
  static isConfigured(): boolean {
    return isSupabaseConfigured && supabase !== null;
  }

  // ==========================================
  // UNIDADES / LOJAS
  // ==========================================
  static async getUnits(): Promise<StoreUnit[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('empresas_unidades')
      .select('*')
      .order('codigo_unidade');

    if (error) {
      console.error('Erro ao buscar unidades do Supabase:', error);
      throw error;
    }

    return (data || []).map((u: any) => ({
      id: u.id,
      codigo: u.codigo_unidade,
      nome: u.nome,
      tipo: u.tipo,
      cep: u.cep || undefined,
      endereco: u.endereco,
      cidade: u.cidade,
      telefone: u.telefone_whatsapp,
      chavePix: u.chave_pix || '',
      ativo: u.ativo
    }));
  }

  static async saveUnit(unit: StoreUnit): Promise<StoreUnit> {
    if (!this.isConfigured()) return unit;

    const payload = {
      id: unit.id.startsWith('u-') ? undefined : unit.id,
      codigo_unidade: unit.codigo,
      nome: unit.nome,
      tipo: unit.tipo,
      cep: unit.cep || null,
      endereco: unit.endereco,
      cidade: unit.cidade,
      telefone_whatsapp: unit.telefone,
      chave_pix: unit.chavePix,
      ativo: unit.ativo
    };

    const { data, error } = await supabase!
      .from('empresas_unidades')
      .upsert(payload, { onConflict: 'codigo_unidade' })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      codigo: data.codigo_unidade,
      nome: data.nome,
      tipo: data.tipo,
      cep: data.cep || undefined,
      endereco: data.endereco,
      cidade: data.cidade,
      telefone: data.telefone_whatsapp,
      chavePix: data.chave_pix || '',
      ativo: data.ativo
    };
  }

  static async deleteUnit(unitId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('empresas_unidades')
      .delete()
      .eq('id', unitId);
    if (error) throw error;
  }

  // ==========================================
  // CATEGORIAS
  // ==========================================
  static async getCategories(): Promise<Category[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('categorias')
      .select('*')
      .order('ordem');

    if (error) {
      console.error('Erro ao buscar categorias do Supabase:', error);
      throw error;
    }

    return (data || []).map((c: any) => ({
      id: c.id,
      nome: c.nome,
      ordem: c.ordem,
      ativo: c.ativo
    }));
  }

  static async saveCategory(cat: Category): Promise<Category> {
    if (!this.isConfigured()) return cat;

    const payload = {
      id: cat.id.startsWith('cat-') ? undefined : cat.id,
      nome: cat.nome,
      ordem: cat.ordem,
      ativo: cat.ativo
    };

    const { data, error } = await supabase!
      .from('categorias')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      nome: data.nome,
      ordem: data.ordem,
      ativo: data.ativo
    };
  }

  static async deleteCategory(catId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('categorias')
      .delete()
      .eq('id', catId);
    if (error) throw error;
  }

  // ==========================================
  // PRODUTOS
  // ==========================================
  static async getProducts(): Promise<Product[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('produtos')
      .select('*')
      .order('codigo_sku');

    if (error) {
      console.error('Erro ao buscar produtos do Supabase:', error);
      throw error;
    }

    return (data || []).map((p: any) => ({
      id: p.id,
      sku: p.codigo_sku,
      descricao: p.descricao,
      fotoUrl: p.foto_url || '',
      precoUnitario: Number(p.preco_unitario),
      unidade: p.unidade_medida,
      categoriaId: p.categoria_id,
      tempoProducaoMinutos: p.tempo_producao_minutos || 30,
      ativo: p.ativo,
      cardapioUnidades: Array.isArray(p.cardapio_unidades) ? p.cardapio_unidades.map(String) : [],
      cardapioIds: Array.isArray(p.cardapio_ids) ? p.cardapio_ids.map(String) : []
    }));
  }

  static async saveProduct(prod: Product): Promise<Product> {
    if (!this.isConfigured()) return prod;

    const payload = {
      id: prod.id.startsWith('p-') ? undefined : prod.id,
      codigo_sku: prod.sku,
      descricao: prod.descricao,
      foto_url: prod.fotoUrl,
      preco_unitario: prod.precoUnitario,
      unidade_medida: prod.unidade,
      categoria_id: prod.categoriaId,
      tempo_producao_minutos: prod.tempoProducaoMinutos,
      ativo: prod.ativo,
      cardapio_unidades: Array.isArray(prod.cardapioUnidades) ? prod.cardapioUnidades : [],
      cardapio_ids: Array.isArray(prod.cardapioIds) ? prod.cardapioIds : []
    };

    const { data, error } = await supabase!
      .from('produtos')
      .upsert(payload, { onConflict: 'codigo_sku' })
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      sku: data.codigo_sku,
      descricao: data.descricao,
      fotoUrl: data.foto_url || '',
      precoUnitario: Number(data.preco_unitario),
      unidade: data.unidade_medida,
      categoriaId: data.categoria_id,
      tempoProducaoMinutos: data.tempo_producao_minutos,
      ativo: data.ativo,
      cardapioUnidades: Array.isArray(data.cardapio_unidades) ? data.cardapio_unidades.map(String) : [],
      cardapioIds: Array.isArray(data.cardapio_ids) ? data.cardapio_ids.map(String) : []
    };
  }

  static async deleteProduct(productId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('produtos')
      .delete()
      .eq('id', productId);
    if (error) throw error;
  }

  // ==========================================
  // CARDÁPIOS DIGITAIS PERSONALIZADOS
  // ==========================================
  static async getDigitalMenus(): Promise<DigitalMenu[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('cardapios')
      .select('id, slug, nome, descricao, ativo, ordem, created_at')
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true });

    if (error) {
      console.error('Erro ao buscar cardápios do Supabase:', error);
      throw error;
    }

    return (data || []).map((m: any) => ({
      id: String(m.id),
      slug: String(m.slug),
      nome: String(m.nome),
      descricao: m.descricao ? String(m.descricao) : undefined,
      ativo: m.ativo !== false,
      ordem: Number(m.ordem ?? 0),
      createdAt: m.created_at ? String(m.created_at) : undefined
    }));
  }

  static async saveDigitalMenu(menu: DigitalMenu): Promise<DigitalMenu> {
    if (!this.isConfigured()) return menu;

    const isNew = menu.id.startsWith('menu-');
    const payload = {
      ...(isNew ? {} : { id: menu.id }),
      slug: menu.slug.trim(),
      nome: menu.nome.trim(),
      descricao: menu.descricao?.trim() || null,
      ativo: menu.ativo,
      ordem: Number(menu.ordem ?? 0)
    };

    const { data, error } = await supabase!
      .from('cardapios')
      .upsert(payload, isNew ? { onConflict: 'slug' } : undefined)
      .select('id, slug, nome, descricao, ativo, ordem, created_at')
      .single();

    if (error) throw error;
    return {
      id: String(data.id),
      slug: String(data.slug),
      nome: String(data.nome),
      descricao: data.descricao ? String(data.descricao) : undefined,
      ativo: data.ativo !== false,
      ordem: Number(data.ordem ?? 0),
      createdAt: data.created_at ? String(data.created_at) : undefined
    };
  }

  static async deleteDigitalMenu(menuId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('cardapios')
      .delete()
      .eq('id', menuId);
    if (error) throw error;
  }

  // ==========================================
  // PEDIDOS & ITENS
  // ==========================================
  static async getOrders(): Promise<Order[]> {
    if (!this.isConfigured()) return [];
    
    // Fetch orders and nested items
    const { data, error } = await supabase!
      .from('pedidos')
      .select(`
        *,
        itens:itens_pedido (
          id,
          produto_id,
          quantidade,
          preco_unitario,
          subtotal,
          observacoes_item
        )
      `)
      .order('data_pedido', { ascending: false });

    if (error) {
      console.error('Erro ao buscar pedidos do Supabase:', error);
      throw error;
    }

    return (data || []).map((o: any) => {
      const paymentMeta = decodePaymentInstructions(o.instrucoes_pagamento);
      return {
        id: o.id,
        numeroPedido: o.numero_pedido,
        status: o.status as OrderStatus,
        dataPedido: o.data_pedido,
        dataHoraEntrega: o.data_hora_entrega,
        dataHoraEntregaFim: o.data_hora_entrega_fim || undefined,
        turnoEntrega: o.turno_entrega || undefined,
        tipoEntrega: o.tipo_entrega,
        unidadeOrigemId: o.unidade_origem_id,
        unidadeRetiradaId: o.unidade_retirada_id || undefined,
        clienteNome: o.cliente_nome,
        clienteTelefone: o.cliente_telefone,
        clienteEndereco: o.cliente_endereco || '',
        enderecoEntrega: o.endereco_entrega || '',
        valorSubtotal: Number(o.valor_subtotal),
        taxaEntrega: Number(o.taxa_entrega),
        desconto: Number(o.desconto),
        valorTotal: Number(o.valor_total),
        formaPagamento: o.forma_pagamento,
        bonificado: Boolean(o.bonificado),
        bonificadoMotivo: (o.bonificado_motivo as BonificadoMotivo) || undefined,
        statusPagamento: paymentMeta.statusPagamento,
        valorPago: paymentMeta.valorPago,
        trocoPara: o.troco_para ? Number(o.troco_para) : undefined,
        instrucoesPagamento: paymentMeta.instrucoesPagamento,
        motivoCancelamento: paymentMeta.motivoCancelamento,
        observacoes: o.observacoes || '',
        detalheEntrega: o.detalhe_entrega || '',
        trackingToken: o.codigo_rastreio ? String(o.codigo_rastreio) : undefined,
        campanhaCodigo: o.campanha_codigo ? String(o.campanha_codigo) : undefined,
        itens: (o.itens || []).map((i: any) => ({
          id: i.id,
          produtoId: i.produto_id,
          quantidade: Number(i.quantidade),
          precoUnitario: Number(i.preco_unitario),
          subtotal: Number(i.subtotal),
          observacoes: i.observacoes_item || undefined
        }))
      };
    });
  }

  static async saveOrder(order: Order): Promise<Order> {
    if (!this.isConfigured()) return order;

    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const hasValidId = isUuid(order.id);
    const normalizedDeliveryIso = order.dataHoraEntrega
      ? new Date(order.dataHoraEntrega).toISOString()
      : new Date().toISOString();

    const normalizedDeliveryEndIso = order.dataHoraEntregaFim
      ? new Date(order.dataHoraEntregaFim).toISOString()
      : null;

    const orderPayload: Record<string, any> = {
      numero_pedido: order.numeroPedido,
      status: order.status,
      data_pedido: order.dataPedido ? new Date(order.dataPedido).toISOString() : new Date().toISOString(),
      data_hora_entrega: normalizedDeliveryIso,
      ...(normalizedDeliveryEndIso ? { data_hora_entrega_fim: normalizedDeliveryEndIso } : {}),
      ...(order.tipoEntrega === 'DELIVERY' && order.turnoEntrega
        ? { turno_entrega: order.turnoEntrega }
        : {}),
      tipo_entrega: order.tipoEntrega,
      unidade_origem_id: order.unidadeOrigemId,
      unidade_retirada_id: isUuid(order.unidadeRetiradaId) ? order.unidadeRetiradaId : null,
      cliente_nome: order.clienteNome,
      cliente_telefone: order.clienteTelefone,
      cliente_endereco: order.clienteEndereco || null,
      endereco_entrega: order.enderecoEntrega || null,
      valor_subtotal: order.valorSubtotal,
      taxa_entrega: order.taxaEntrega,
      desconto: order.desconto,
      valor_total: order.valorTotal,
      forma_pagamento: order.formaPagamento,
      bonificado: Boolean(order.bonificado),
      bonificado_motivo: order.bonificado ? (order.bonificadoMotivo || null) : null,
      troco_para: order.trocoPara ?? null,
      instrucoes_pagamento: encodePaymentInstructions(
        order.instrucoesPagamento,
        order.statusPagamento,
        order.valorPago,
        order.status === 'CANCELADO' ? order.motivoCancelamento : undefined
      ),
      observacoes: order.observacoes || null,
      detalhe_entrega: order.detalheEntrega || null,
      campanha_codigo: order.campanhaCodigo ? order.campanhaCodigo.trim().slice(0, 60) : null,
      updated_at: new Date().toISOString()
    };

    const executeSave = async (payload: Record<string, any>) => {
      if (hasValidId) {
        return supabase!
          .from('pedidos')
          .update(payload)
          .eq('id', order.id)
          .select()
          .single();
      }
      return supabase!
        .from('pedidos')
        .upsert(payload, { onConflict: 'numero_pedido' })
        .select()
        .single();
    };

    let { data: savedOrder, error } = await executeSave(orderPayload);
    if (
      error &&
      (error.message?.includes('data_hora_entrega_fim') ||
        error.message?.includes('turno_entrega') ||
        error.message?.includes('bonificado'))
    ) {
      const {
        data_hora_entrega_fim: _omittedEnd,
        turno_entrega: _omittedTurno,
        bonificado: _omittedBonif,
        bonificado_motivo: _omittedBonifMotivo,
        ...fallbackPayload
      } = orderPayload;
      ({ data: savedOrder, error } = await executeSave(fallbackPayload));
    }
    if (error) throw error;

    // Remove old items and re-insert
    await supabase!.from('itens_pedido').delete().eq('pedido_id', savedOrder.id);

    if (order.itens && order.itens.length > 0) {
      const itemsPayload = order.itens.map(item => ({
        pedido_id: savedOrder.id,
        produto_id: item.produtoId,
        quantidade: item.quantidade,
        preco_unitario: item.precoUnitario,
        subtotal: item.subtotal,
        observacoes_item: item.observacoes || null
      }));

      const { data: savedItems, error: itemsError } = await supabase!
        .from('itens_pedido')
        .insert(itemsPayload)
        .select();

      if (itemsError) throw itemsError;

      return {
        ...order,
        id: savedOrder.id,
        trackingToken: savedOrder.codigo_rastreio ? String(savedOrder.codigo_rastreio) : order.trackingToken,
        itens: (savedItems || []).map((i: any) => ({
          id: i.id,
          produtoId: i.produto_id,
          quantidade: Number(i.quantidade),
          precoUnitario: Number(i.preco_unitario),
          subtotal: Number(i.subtotal),
          observacoes: i.observacoes_item || undefined
        }))
      };
    }

    return {
      ...order,
      id: savedOrder.id,
      trackingToken: savedOrder.codigo_rastreio ? String(savedOrder.codigo_rastreio) : order.trackingToken,
    };
  }

  static async updateOrderStatus(orderId: string, status: OrderStatus): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('pedidos')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', orderId);

    if (error) throw error;
  }

  static async deleteOrder(orderId: string, forceCancelFirst = false): Promise<void> {
    if (!this.isConfigured() || orderId.startsWith('ord-')) return;
    if (forceCancelFirst) {
      await supabase!
        .from('pedidos')
        .update({ status: 'CANCELADO', updated_at: new Date().toISOString() })
        .eq('id', orderId);
    }
    await supabase!.from('itens_pedido').delete().eq('pedido_id', orderId);
    const { error } = await supabase!
      .from('pedidos')
      .delete()
      .eq('id', orderId)
      .in('status', ['PENDENTE', 'CANCELADO']);
    if (error) throw error;
  }

  // ==========================================
  // ESTOQUE
  // ==========================================
  static async getStock(): Promise<StockItem[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('estoque_unidades')
      .select('*');

    if (error) {
      console.error('Erro ao buscar estoque:', error);
      throw error;
    }

    return (data || []).map((s: any) => ({
      id: s.id,
      unidadeId: s.unidade_id,
      produtoId: s.produto_id,
      quantidadeAtual: Number(s.quantidade_atual),
      quantidadeMinima: Number(s.quantidade_minima),
      dataAtualizacao: s.data_atualizacao
    }));
  }

  static async saveStock(stockItems: StockItem[]): Promise<void> {
    if (!this.isConfigured() || stockItems.length === 0) return;

    const payload = stockItems.map(s => ({
      unidade_id: s.unidadeId,
      produto_id: s.produtoId,
      quantidade_atual: s.quantidadeAtual,
      quantidade_minima: s.quantidadeMinima,
      data_atualizacao: new Date().toISOString()
    }));

    const { error } = await supabase!
      .from('estoque_unidades')
      .upsert(payload, { onConflict: 'unidade_id,produto_id' });

    if (error) throw error;
  }

  static async deleteStockItem(stockId: string): Promise<void> {
    if (!this.isConfigured() || stockId.startsWith('st-')) return;
    const { error } = await supabase!
      .from('estoque_unidades')
      .delete()
      .eq('id', stockId);
    if (error) throw error;
  }

  static async deleteStockByUnitProduct(unidadeId: string, produtoId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('estoque_unidades')
      .delete()
      .eq('unidade_id', unidadeId)
      .eq('produto_id', produtoId);
    if (error) throw error;
  }

  static async getStockMovements(): Promise<StockMovement[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('movimentacoes_estoque')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Erro ao buscar movimentações de estoque:', error);
      throw error;
    }

    return (data || []).map((m: any) => ({
      id: m.id,
      unidadeId: m.unidade_origem_id || m.unidade_id,
      produtoId: m.produto_id,
      tipo:
        m.tipo === 'SAIDA_VENDA' || m.tipo === 'PERDA'
          ? 'SAIDA'
          : m.tipo === 'AJUSTE_INVENTARIO' || m.tipo === 'TRANSFERENCIA'
          ? 'AJUSTE'
          : m.tipo,
      quantidade: Number(m.quantidade),
      motivo: m.motivo || undefined,
      referenciaId: m.referencia_id || undefined,
      dataMovimentacao: m.created_at || m.data_movimentacao
    }));
  }

  static async saveStockMovement(mov: StockMovement): Promise<StockMovement> {
    if (!this.isConfigured() || mov.quantidade <= 0) return mov;
    const isClientGenerated = mov.id.startsWith('mov-');
    const dbTipo =
      mov.tipo === 'SAIDA'
        ? 'SAIDA_VENDA'
        : mov.tipo === 'AJUSTE'
        ? 'AJUSTE_INVENTARIO'
        : mov.tipo;
    const payload: any = {
      unidade_origem_id: mov.unidadeId,
      produto_id: mov.produtoId,
      tipo: dbTipo,
      quantidade: mov.quantidade,
      motivo: mov.motivo || null,
      created_at: mov.dataMovimentacao || new Date().toISOString()
    };
    if (!isClientGenerated) {
      payload.id = mov.id;
    }

    const { data, error } = await supabase!
      .from('movimentacoes_estoque')
      .insert(payload)
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      unidadeId: data.unidade_origem_id || data.unidade_id,
      produtoId: data.produto_id,
      tipo: mov.tipo,
      quantidade: Number(data.quantidade),
      motivo: data.motivo || undefined,
      referenciaId: data.referencia_id || undefined,
      dataMovimentacao: data.created_at || data.data_movimentacao
    };
  }

  // ==========================================
  // CLIENTES
  // ==========================================
  static async getCustomers(): Promise<Customer[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('clientes')
      .select('*')
      .order('nome');

    if (error) {
      console.error('Erro ao buscar clientes:', error);
      throw error;
    }

    return (data || []).map((c: any) => ({
      id: c.id,
      nome: c.nome,
      telefone: c.telefone,
      cep: c.cep || undefined,
      endereco: c.endereco || '',
      detalheEntrega: c.detalhe_entrega || undefined,
      observacoes: c.observacoes || undefined,
      createdAt: c.created_at,
      dataNascimento: c.data_nascimento || undefined,
      datasEspeciais: Array.isArray(c.datas_especiais) ? (c.datas_especiais as CrmSpecialDate[]) : undefined,
      tags: Array.isArray(c.tags) ? c.tags : undefined,
      preferencias: c.preferencias || undefined,
      aceitaCampanhasWhatsapp: Boolean(c.aceita_campanhas_whatsapp),
      optinMarketingEm: c.optin_marketing_em || undefined,
      optinMarketingOrigem: c.optin_marketing_origem || undefined,
      optoutMarketingEm: c.optout_marketing_em || undefined,
      ultimoContatoCrmEm: c.ultimo_contato_crm_em || undefined
    }));
  }

  static async saveCustomer(customer: Customer): Promise<Customer> {
    if (!this.isConfigured()) return customer;

    const isClientGenerated = customer.id.startsWith('cli-');
    const payload: Record<string, any> = {
      id: isClientGenerated ? undefined : customer.id,
      nome: customer.nome,
      telefone: customer.telefone,
      cep: customer.cep || null,
      endereco: customer.endereco || null,
      detalhe_entrega: customer.detalheEntrega || null,
      observacoes: customer.observacoes || null,
      data_nascimento: customer.dataNascimento || null,
      datas_especiais: Array.isArray(customer.datasEspeciais) ? customer.datasEspeciais : [],
      tags: Array.isArray(customer.tags) ? customer.tags : [],
      preferencias: customer.preferencias || null,
      aceita_campanhas_whatsapp: Boolean(customer.aceitaCampanhasWhatsapp),
      optin_marketing_em: customer.optinMarketingEm || null,
      optin_marketing_origem: customer.optinMarketingOrigem || null,
      optout_marketing_em: customer.optoutMarketingEm || null,
      ultimo_contato_crm_em: customer.ultimoContatoCrmEm || null,
      updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase!
      .from('clientes')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;
    return {
      id: data.id,
      nome: data.nome,
      telefone: data.telefone,
      cep: data.cep || undefined,
      endereco: data.endereco || '',
      detalheEntrega: data.detalhe_entrega || undefined,
      observacoes: data.observacoes || undefined,
      createdAt: data.created_at,
      dataNascimento: data.data_nascimento || undefined,
      datasEspeciais: Array.isArray(data.datas_especiais) ? (data.datas_especiais as CrmSpecialDate[]) : undefined,
      tags: Array.isArray(data.tags) ? data.tags : undefined,
      preferencias: data.preferencias || undefined,
      aceitaCampanhasWhatsapp: Boolean(data.aceita_campanhas_whatsapp),
      optinMarketingEm: data.optin_marketing_em || undefined,
      optinMarketingOrigem: data.optin_marketing_origem || undefined,
      optoutMarketingEm: data.optout_marketing_em || undefined,
      ultimoContatoCrmEm: data.ultimo_contato_crm_em || undefined
    };
  }

  static async deleteCustomer(customerId: string): Promise<void> {
    if (!this.isConfigured() || customerId.startsWith('cli-')) return;
    const { error } = await supabase!
      .from('clientes')
      .delete()
      .eq('id', customerId);
    if (error) throw error;
  }

  // ==========================================
  // USUÁRIOS E PERFIS
  // ==========================================
  static async getUsers(): Promise<UserProfile[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('usuarios_perfis')
      .select('id, email, nome, avatar_url, role, unidade_padrao_id, ativo, crm_habilitado, unidades_permitidas, telas_permitidas')
      .order('nome');

    if (error) {
      console.error('Erro ao buscar usuários:', error);
      throw error;
    }

    return (data || []).map((u: any) => {
      const role = (u.role || 'ATENDIMENTO') as UserProfile['role'];
      return {
        id: u.id,
        email: u.email,
        nome: u.nome,
        avatarUrl: u.avatar_url || '',
        role,
        unidadePadraoId: u.unidade_padrao_id || '',
        autenticadoGoogle: false,
        ativo: u.ativo !== false,
        crmHabilitado: role === 'CONFEITEIRO' ? false : u.crm_habilitado !== false,
        unidadesPermitidas: Array.isArray(u.unidades_permitidas) ? u.unidades_permitidas : [],
        telasPermitidas: normalizeAllowedScreens(u.telas_permitidas)
      };
    });
  }

  static async saveUser(user: UserProfile): Promise<UserProfile> {
    if (!this.isConfigured()) return user;

    const pinTrimmed = user.senha?.trim();
    const hasValidPin = Boolean(pinTrimmed && /^\d{8}$/.test(pinTrimmed));
    const resolvedCrmHabilitado =
      user.role === 'CONFEITEIRO' ? false : user.crmHabilitado !== false;
    const resolvedTelasPermitidas = Array.isArray(user.telasPermitidas)
      ? normalizeAllowedScreens(user.telasPermitidas) ?? []
      : null;

    // Prefer Edge Function when deployed (updates Auth + bcrypt credentials + profile atomically)
    try {
      const { data: fnData, error: fnErr } = await supabase!.functions.invoke('operator-auth', {
        body: {
          action: 'manage_user',
          user: {
            ...user,
            crmHabilitado: resolvedCrmHabilitado,
            telasPermitidas: resolvedTelasPermitidas,
            senha: hasValidPin ? pinTrimmed : undefined
          }
        }
      });

      if (!fnErr && fnData?.ok && fnData?.user) {
        const saved = fnData.user;
        // Also ensure crm_habilitado / telas_permitidas are persisted directly if deployed Edge Function is older
        const directUpdates: Record<string, unknown> = {};
        if (saved.id && saved.crm_habilitado === undefined) {
          directUpdates.crm_habilitado = resolvedCrmHabilitado;
        }
        if (saved.id && saved.telas_permitidas === undefined) {
          directUpdates.telas_permitidas = resolvedTelasPermitidas;
        }
        if (saved.id && Object.keys(directUpdates).length > 0) {
          await supabase!
            .from('usuarios_perfis')
            .update(directUpdates)
            .eq('id', saved.id)
            .then(() => undefined, () => undefined);
        }
        const savedRole = (saved.role || 'ATENDIMENTO') as UserProfile['role'];
        return {
          id: saved.id,
          email: saved.email,
          nome: saved.nome,
          avatarUrl: saved.avatar_url || '',
          role: savedRole,
          unidadePadraoId: saved.unidade_padrao_id || '',
          autenticadoGoogle: user.autenticadoGoogle,
          ativo: saved.ativo !== false,
          crmHabilitado:
            savedRole === 'CONFEITEIRO'
              ? false
              : saved.crm_habilitado !== undefined
              ? Boolean(saved.crm_habilitado)
              : resolvedCrmHabilitado,
          unidadesPermitidas: Array.isArray(saved.unidades_permitidas) ? saved.unidades_permitidas : [],
          telasPermitidas:
            saved.telas_permitidas !== undefined
              ? normalizeAllowedScreens(saved.telas_permitidas)
              : normalizeAllowedScreens(resolvedTelasPermitidas)
        };
      }
      if (fnData && fnData.ok === false && fnData.message) {
        throw new Error(fnData.message);
      }
    } catch (fnCatchErr: any) {
      const msg = String(fnCatchErr?.message || '');
      if (
        msg &&
        !msg.includes('Failed to send') &&
        !msg.includes('FunctionsFetchError') &&
        !msg.includes('404')
      ) {
        throw fnCatchErr;
      }
    }

    const isClientGenerated = !user.id || user.id.startsWith('usr-');
    const isUuid = (v?: string) => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

    const payload: any = {
      email: user.email.trim().toLowerCase(),
      nome: user.nome.trim(),
      avatar_url: user.avatarUrl || null,
      role: user.role,
      unidade_padrao_id: isUuid(user.unidadePadraoId) ? user.unidadePadraoId : null,
      ativo: user.ativo !== false,
      crm_habilitado: resolvedCrmHabilitado,
      unidades_permitidas: Array.isArray(user.unidadesPermitidas) ? user.unidadesPermitidas : [],
      telas_permitidas: resolvedTelasPermitidas
    };
    if (!isClientGenerated && isUuid(user.id)) {
      payload.id = user.id;
    }

    const { data, error } = await supabase!
      .from('usuarios_perfis')
      .upsert(payload, { onConflict: 'email' })
      .select('id, email, nome, avatar_url, role, unidade_padrao_id, ativo, crm_habilitado, unidades_permitidas, telas_permitidas')
      .single();

    if (error) throw error;

    if (hasValidPin) {
      try {
        const { error: pinErr } = await supabase!.rpc('atualizar_pin_operador', {
          p_usuario_id: data.id,
          p_novo_pin: pinTrimmed
        });
        if (pinErr) {
          console.warn('Falha ao atualizar PIN via RPC:', pinErr);
        }
      } catch (pinCatch) {
        console.warn('Falha ao atualizar PIN via RPC:', pinCatch);
      }
    }

    return {
      id: data.id,
      email: data.email,
      nome: data.nome,
      avatarUrl: data.avatar_url || '',
      role: data.role as UserProfile['role'],
      unidadePadraoId: data.unidade_padrao_id || '',
      autenticadoGoogle: user.autenticadoGoogle,
      ativo: data.ativo !== false,
      crmHabilitado:
        data.role === 'CONFEITEIRO' ? false : data.crm_habilitado !== false,
      unidadesPermitidas: Array.isArray(data.unidades_permitidas) ? data.unidades_permitidas : [],
      telasPermitidas: normalizeAllowedScreens(data.telas_permitidas)
    };
  }

  static async toggleUserCrm(userId: string, crmHabilitado: boolean): Promise<void> {
    if (!this.isConfigured() || userId.startsWith('usr-')) return;
    try {
      const { data: fnData, error: fnErr } = await supabase!.functions.invoke('operator-auth', {
        body: { action: 'toggle_crm', userId, crmHabilitado }
      });
      if (!fnErr && fnData?.ok) return;
    } catch {
      // Fallback directly to usuarios_perfis (requires ADMIN RLS)
    }

    const { error } = await supabase!
      .from('usuarios_perfis')
      .update({ crm_habilitado: crmHabilitado })
      .eq('id', userId);
    if (error) throw error;
  }

  static async toggleUserActive(userId: string, ativo: boolean): Promise<void> {
    if (!this.isConfigured() || userId.startsWith('usr-')) return;
    try {
      const { data: fnData, error: fnErr } = await supabase!.functions.invoke('operator-auth', {
        body: { action: 'toggle_active', userId, ativo }
      });
      if (!fnErr && fnData?.ok) return;
    } catch {
      // Fallback when operator-auth Edge Function is not yet deployed
    }

    const { error } = await supabase!
      .from('usuarios_perfis')
      .update({ ativo })
      .eq('id', userId);
    if (error) throw error;
  }

  // ==========================================
  // PRODUÇÃO CENTRALIZADA
  // ==========================================
  static async getProductionOrders(): Promise<ProductionOrder[]> {
    if (!this.isConfigured()) return [];

    const { data, error } = await supabase!
      .from('ordens_producao')
      .select(`
        *,
        itens:itens_producao (
          id,
          produto_id,
          quantidade_planejada,
          quantidade_produzida,
          unidade_destino_id,
          pedido_origem_id
        )
      `)
      .order('data_producao', { ascending: false });

    if (error) {
      console.error('Erro ao buscar ordens de produção:', error);
      throw error;
    }

    return (data || []).map((op: any) => {
      let itemStatuses: Record<string, ProductionStatus> = {};
      let obsText = op.observacoes || '';
      if (obsText.startsWith('{')) {
        try {
          const parsed = JSON.parse(obsText);
          itemStatuses = parsed.itemStatuses || {};
          obsText = parsed.notes || '';
        } catch {
          // keep plain text
        }
      }

      return {
        id: op.id,
        codigoOrdem: op.codigo_ordem,
        dataProducao: op.data_producao,
        turno: op.turno as ProductionShift,
        status: op.status as ProductionStatus,
        unidadeId: op.unidade_id,
        observacoes: obsText,
        estoqueMovimentado: op.estoque_movimentado === true,
        itemStatuses,
        itens: (op.itens || []).map((i: any) => ({
          produtoId: i.produto_id,
          quantidadePlanejada: Number(i.quantidade_planejada),
          quantidadeProduzida: Number(i.quantidade_produzida),
          unidadeDestinoId: i.unidade_destino_id || undefined
        }))
      };
    });
  }

  static async saveProductionOrder(po: ProductionOrder): Promise<ProductionOrder> {
    if (!this.isConfigured()) return po;

    const isClientGenerated = po.id.startsWith('op-');
    const serializedObs = JSON.stringify({
      notes: po.observacoes || '',
      itemStatuses: po.itemStatuses || {}
    });

    const payload = {
      id: isClientGenerated ? undefined : po.id,
      codigo_ordem: po.codigoOrdem,
      data_producao: po.dataProducao,
      turno: po.turno,
      status: po.status,
      unidade_id: po.unidadeId,
      observacoes: serializedObs,
      estoque_movimentado: po.estoqueMovimentado === true
    };

    const { data: savedOp, error: opError } = await supabase!
      .from('ordens_producao')
      .upsert(payload, { onConflict: 'codigo_ordem' })
      .select()
      .single();

    if (opError) throw opError;

    await supabase!.from('itens_producao').delete().eq('ordem_producao_id', savedOp.id);

    if (po.itens && po.itens.length > 0) {
      const itemsPayload = po.itens.map(item => ({
        ordem_producao_id: savedOp.id,
        produto_id: item.produtoId,
        quantidade_planejada: item.quantidadePlanejada,
        quantidade_produzida: item.quantidadeProduzida,
        unidade_destino_id: item.unidadeDestinoId || null
      }));

      const { error: itemsError } = await supabase!
        .from('itens_producao')
        .insert(itemsPayload);

      if (itemsError) throw itemsError;
    }

    return { ...po, id: savedOp.id };
  }

  // ==========================================
  // REALTIME SUBSCRIPTIONS
  // ==========================================
  static subscribeToOrders(onUpdate: () => void) {
    if (!this.isConfigured()) return () => {};

    const channel = supabase!
      .channel('realtime_pedidos_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedidos' },
        () => {
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      supabase!.removeChannel(channel);
    };
  }

  static subscribeToProduction(onUpdate: () => void) {
    if (!this.isConfigured()) return () => {};

    const channel = supabase!
      .channel('realtime_producao_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ordens_producao' },
        () => {
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      supabase!.removeChannel(channel);
    };
  }

  static subscribeToCrm(onUpdate: () => void) {
    if (!this.isConfigured()) return () => {};

    const channel = supabase!
      .channel('realtime_crm_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'crm_leads' },
        () => {
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'crm_interacoes' },
        () => {
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      supabase!.removeChannel(channel);
    };
  }

  static subscribeToCrmProspecting(onUpdate: () => void) {
    if (!this.isConfigured()) return () => {};

    const channel = supabase!
      .channel('realtime_crm_prospecting_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'crm_prospects' },
        () => onUpdate()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'crm_prospeccao_fila' },
        () => onUpdate()
      )
      .subscribe();

    return () => {
      supabase!.removeChannel(channel);
    };
  }

  // ==========================================
  // SEMENTEIRA AUTOMÁTICA (SEED)
  // ==========================================
  static async seedInitialCatalog(
    fallbackUnits: StoreUnit[],
    fallbackCategories: Category[],
    fallbackProducts: Product[]
  ): Promise<{ units: StoreUnit[]; categories: Category[]; products: Product[] }> {
    if (!this.isConfigured()) {
      return { units: fallbackUnits, categories: fallbackCategories, products: fallbackProducts };
    }

    // 1. Verificar se unidades existem
    let existingUnits = await this.getUnits();
    if (existingUnits.length === 0) {
      for (const u of fallbackUnits) {
        await this.saveUnit(u);
      }
      existingUnits = await this.getUnits();
    }

    // 2. Verificar se categorias existem
    let existingCats = await this.getCategories();
    if (existingCats.length === 0) {
      for (const c of fallbackCategories) {
        await this.saveCategory(c);
      }
      existingCats = await this.getCategories();
    }

    // Mapeamento de categorias por nome para vincular produtos aos UUIDs reais
    const catMap = new Map(existingCats.map(c => [c.nome.toLowerCase(), c.id]));

    // 3. Verificar se produtos existem
    let existingProds = await this.getProducts();
    if (existingProds.length === 0) {
      for (const p of fallbackProducts) {
        // Encontrar categoria real correspondente
        const matchedCat = fallbackCategories.find(c => c.id === p.categoriaId);
        const realCatId = (matchedCat && catMap.get(matchedCat.nome.toLowerCase())) || existingCats[0]?.id;
        
        if (realCatId) {
          await this.saveProduct({
            ...p,
            categoriaId: realCatId
          });
        }
      }
      existingProds = await this.getProducts();
    }

    return {
      units: existingUnits,
      categories: existingCats,
      products: existingProds
    };
  }

  // ==========================================
  // LIMPAR & POPULAR MOCK DATA (PRESERVANDO PRODUTOS, CATEGORIAS, USUÁRIOS E UNIDADES)
  // ==========================================
  static async cleanMockData(): Promise<void> {
    if (!this.isConfigured()) throw new Error('Supabase não configurado');

    // Remove apenas registros identificados com "MOCK".
    // Nunca altera empresas_unidades, produtos, categorias, usuarios_perfis nem registros reais.
    const { data: mockPOs, error: mockPoQueryErr } = await supabase!
      .from('ordens_producao')
      .select('id')
      .ilike('codigo_ordem', '%MOCK%');
    if (mockPoQueryErr) throw new Error(`Erro ao consultar ordens_producao mock: ${mockPoQueryErr.message}`);
    const mockPoIds = (mockPOs || []).map((r: any) => r.id);

    const { data: mockOrders, error: mockOrdQueryErr } = await supabase!
      .from('pedidos')
      .select('id')
      .ilike('numero_pedido', '%MOCK%');
    if (mockOrdQueryErr) throw new Error(`Erro ao consultar pedidos mock: ${mockOrdQueryErr.message}`);
    const mockOrderIds = (mockOrders || []).map((r: any) => r.id);

    if (mockPoIds.length > 0) {
      const { error } = await supabase!
        .from('itens_producao')
        .delete()
        .in('ordem_producao_id', mockPoIds);
      if (error) throw new Error(`Erro ao limpar itens_producao mock: ${error.message}`);
    }

    if (mockOrderIds.length > 0) {
      const { error: poRefErr } = await supabase!
        .from('itens_producao')
        .delete()
        .in('pedido_origem_id', mockOrderIds);
      if (poRefErr) throw new Error(`Erro ao limpar referências de pedido em itens_producao mock: ${poRefErr.message}`);

      const { error: itemOrdErr } = await supabase!
        .from('itens_pedido')
        .delete()
        .in('pedido_id', mockOrderIds);
      if (itemOrdErr) throw new Error(`Erro ao limpar itens_pedido mock: ${itemOrdErr.message}`);
    }

    const { error: itemObsErr } = await supabase!
      .from('itens_pedido')
      .delete()
      .ilike('observacoes_item', '%MOCK%');
    if (itemObsErr) throw new Error(`Erro ao limpar itens_pedido marcados com MOCK: ${itemObsErr.message}`);

    const { error: movErr } = await supabase!
      .from('movimentacoes_estoque')
      .delete()
      .ilike('motivo', '%MOCK%');
    if (movErr) throw new Error(`Erro ao limpar movimentacoes_estoque mock: ${movErr.message}`);

    const { error: poDelErr } = await supabase!
      .from('ordens_producao')
      .delete()
      .ilike('codigo_ordem', '%MOCK%');
    if (poDelErr) throw new Error(`Erro ao limpar ordens_producao mock: ${poDelErr.message}`);

    const { error: ordDelErr } = await supabase!
      .from('pedidos')
      .delete()
      .ilike('numero_pedido', '%MOCK%');
    if (ordDelErr) throw new Error(`Erro ao limpar pedidos mock: ${ordDelErr.message}`);

    const { error: custDelErr } = await supabase!
      .from('clientes')
      .delete()
      .ilike('observacoes', '%MOCK%');
    if (custDelErr) throw new Error(`Erro ao limpar clientes mock: ${custDelErr.message}`);
  }

  static async populateMockData(): Promise<{
    categorias: number;
    produtos: number;
    clientes: number;
    pedidos: number;
    itensPedido: number;
    estoque: number;
    movimentacoes: number;
    ordensProducao: number;
    itensProducao: number;
  }> {
    if (!this.isConfigured()) throw new Error('Supabase não configurado');

    const units = await this.getUnits();
    if (units.length === 0) {
      throw new Error('Nenhuma unidade cadastrada em empresas_unidades. Cadastre ao menos uma unidade antes de popular.');
    }

    // Garante base operacional limpa (preservando produtos, categorias, usuarios_perfis e empresas_unidades)
    await this.cleanMockData();

    const centralUnit = units.find(u => u.tipo === 'CENTRAL') || units[0];
    const lojaUnits = units.filter(u => u.tipo === 'LOJA');
    const unitPool = lojaUnits.length > 0 ? lojaUnits : units;
    const orderUnitPool = units;

    // 1. Categorias e 2. Produtos: apenas leitura (nunca insere mock em produtos, unidades ou usuários)
    const { data: existingCatRows } = await supabase!.from('categorias').select('*');
    const insertedCats = existingCatRows || [];

    const { data: existingProdRows, error: prodQueryErr } = await supabase!.from('produtos').select('*');
    if (prodQueryErr) throw new Error(`Erro ao consultar produtos: ${prodQueryErr.message}`);
    const insertedProds = existingProdRows || [];
    if (insertedProds.length === 0) {
      throw new Error('Nenhum produto cadastrado em produtos. Cadastre ao menos um produto antes de popular dados mock.');
    }

    // 3. Clientes (45 registros <= 50)
    const firstNames = ['Ana', 'Beatriz', 'Camila', 'Daniela', 'Eduardo', 'Fernanda', 'Gabriel', 'Helena', 'Igor', 'Juliana', 'Lucas', 'Mariana', 'Natália', 'Pedro', 'Rafael'];
    const lastNames = ['Silva', 'Santos', 'Oliveira', 'Souza', 'Pereira', 'Costa', 'Rodrigues', 'Almeida', 'Nascimento', 'Lima', 'Araújo', 'Fernandes', 'Carvalho', 'Gomes', 'Martins'];
    const neighborhoods: Array<[string, string, string]> = [
      ['Rua das Hortênsias, 142 - Horto Florestal, Salvador - BA', '40295-010', 'Portaria principal, interfone 402'],
      ['Av. Luís Viana Filho, 6430 - Paralela, Salvador - BA', '41730-101', 'Torre Empresarial, recepção térreo'],
      ['Alameda dos Sombreiros, 88 - Caminho das Árvores, Salvador - BA', '41820-420', 'Deixar com o porteiro Marcos'],
      ['Rua Arthur Neiva, 215 - Barra, Salvador - BA', '40140-410', 'Ed. Mar Azul, apto 801'],
      ['Rua Ceará, 310 - Pituba, Salvador - BA', '41830-450', 'Casa com portão branco'],
      ['Rua das Rosas, 520 - Pituba, Salvador - BA', '41810-070', 'Ligar ao chegar na portaria'],
      ['Rua Macapá, 190 - Ondina, Salvador - BA', '40170-150', 'Condomínio Residencial Ondina'],
      ['Av. Tancredo Neves, 1632 - Caminho das Árvores, Salvador - BA', '41820-020', 'Sala 1204, Torre Sul'],
      ['Rua Alagoinhas, 77 - Rio Vermelho, Salvador - BA', '41940-620', 'Apto 302, tocar campainha'],
      ['Rua Waldemar Falcão, 410 - Brotas, Salvador - BA', '40296-710', 'Bloco B, apartamento 504'],
    ];

    const customerPayloads = Array.from({ length: 45 }, (_, i) => {
      const fn = firstNames[i % firstNames.length];
      const ln = lastNames[(i * 3 + Math.floor(i / firstNames.length)) % lastNames.length];
      const [endereco, cep, detalhe] = neighborhoods[i % neighborhoods.length];
      const phoneSuffix = String(1000 + i * 73).slice(0, 4);
      return {
        nome: `${fn} ${ln}`,
        telefone: `(71) 99${String(100 + i).slice(-2)}-${phoneSuffix}`,
        endereco,
        cep,
        detalhe_entrega: detalhe,
        observacoes: i % 4 === 0 ? '[MOCK] Cliente frequente - prefere entrega no período da tarde' : '[MOCK] Cliente gerado para testes',
      };
    });

    const { data: insertedCustomers, error: custErr } = await supabase!
      .from('clientes')
      .insert(customerPayloads)
      .select();
    if (custErr || !insertedCustomers) throw new Error(`Erro ao popular clientes: ${custErr?.message}`);

    // 4. Pedidos (30 registros <= 50) & 5. Itens do Pedido (48 registros <= 50)
    const now = new Date();
    const statuses: OrderStatus[] = [
      'PENDENTE', 'CONFIRMADO', 'EM_PRODUCAO', 'PRONTO', 'EM_ROTA', 'ENTREGUE', 'ENTREGUE', 'ENTREGUE', 'CANCELADO',
    ];
    const paymentMethods: Array<'pix' | 'debito' | 'credito' | 'dinheiro'> = ['pix', 'credito', 'debito', 'dinheiro'];

    const plannedItemsPerOrder = Array.from({ length: 30 }, (_, idx) => {
      const p1 = insertedProds[idx % insertedProds.length];
      const q1 = (idx % 3) + 1;
      const items = [
        {
          produto_id: p1.id,
          quantidade: q1,
          preco_unitario: Number(p1.preco_unitario),
          subtotal: Number((Number(p1.preco_unitario) * q1).toFixed(2)),
        },
      ];
      if (idx < 18) {
        const p2 = insertedProds[(idx + 7) % insertedProds.length];
        items.push({
          produto_id: p2.id,
          quantidade: 1,
          preco_unitario: Number(p2.preco_unitario),
          subtotal: Number(Number(p2.preco_unitario).toFixed(2)),
        });
      }
      return items;
    });

    const orderPayloads = Array.from({ length: 30 }, (_, i) => {
      const cust = insertedCustomers[i % insertedCustomers.length];
      const origem = orderUnitPool[i % orderUnitPool.length];
      const isDelivery = i % 3 !== 2; // 2/3 Delivery, 1/3 Retirada
      const status = statuses[i % statuses.length];
      const dayOffset = i < 10 ? 0 : -(i - 9); // 10 pedidos hoje, 20 nos últimos dias
      const orderDate = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
      const deliveryDate = new Date(orderDate.getTime() + (2 + (i % 5)) * 60 * 60 * 1000);
      const taxa = isDelivery ? (i % 2 === 0 ? 15 : 18) : 0;
      const desconto = i % 5 === 0 ? 10 : 0;
      const subtotal = Number(
        plannedItemsPerOrder[i].reduce((sum, it) => sum + it.subtotal, 0).toFixed(2)
      );
      const total = Number(Math.max(0, subtotal + taxa - desconto).toFixed(2));

      return {
        numero_pedido: `#PED-MOCK-${String(i + 1).padStart(3, '0')}`,
        status,
        data_pedido: orderDate.toISOString(),
        data_hora_entrega: deliveryDate.toISOString(),
        tipo_entrega: isDelivery ? 'DELIVERY' : 'RETIRADA',
        unidade_origem_id: origem.id,
        unidade_retirada_id: isDelivery ? null : orderUnitPool[(i + 1) % orderUnitPool.length].id,
        cliente_nome: cust.nome,
        cliente_telefone: cust.telefone,
        cliente_endereco: cust.endereco,
        endereco_entrega: isDelivery ? cust.endereco : null,
        detalhe_entrega: isDelivery ? cust.detalhe_entrega : 'Retirada no balcão',
        valor_subtotal: subtotal,
        taxa_entrega: taxa,
        desconto,
        valor_total: total,
        forma_pagamento: paymentMethods[i % paymentMethods.length],
        troco_para: paymentMethods[i % paymentMethods.length] === 'dinheiro' ? 200 : null,
        observacoes: i % 3 === 0 ? 'Enviar cartão com dedicatória especial' : null,
      };
    });

    const { data: insertedOrders, error: ordErr } = await supabase!
      .from('pedidos')
      .insert(orderPayloads)
      .select();
    if (ordErr || !insertedOrders) throw new Error(`Erro ao popular pedidos: ${ordErr?.message}`);

    // Até 48 itens_pedido (<= 50): 1 item para cada um dos 30 pedidos + 1 segundo item para os 18 primeiros
    const orderItemPayloads: Array<{
      pedido_id: string;
      produto_id: string;
      quantidade: number;
      preco_unitario: number;
      subtotal: number;
      observacoes_item?: string;
    }> = [];
    insertedOrders.forEach((ord, idx) => {
      plannedItemsPerOrder[idx].forEach(it => {
        orderItemPayloads.push({
          pedido_id: ord.id,
          ...it,
          observacoes_item: '[MOCK]',
        });
      });
    });

    const { error: itemsErr } = await supabase!.from('itens_pedido').insert(orderItemPayloads);
    if (itemsErr) throw new Error(`Erro ao popular itens_pedido: ${itemsErr.message}`);

    // 6. Estoque por Unidade (preenche apenas combinações sem estoque existente, sem sobrescrever saldos reais)
    const stockPayloads: Array<{
      unidade_id: string;
      produto_id: string;
      quantidade_atual: number;
      quantidade_minima: number;
    }> = [];
    const maxProdsForStock = Math.min(insertedProds.length, Math.floor(50 / units.length));
    for (let uIdx = 0; uIdx < units.length; uIdx++) {
      for (let pIdx = 0; pIdx < maxProdsForStock; pIdx++) {
        const prod = insertedProds[pIdx];
        const isLow = (uIdx + pIdx) % 5 === 0;
        stockPayloads.push({
          unidade_id: units[uIdx].id,
          produto_id: prod.id,
          quantidade_atual: isLow ? 2 : 12 + ((uIdx * 3 + pIdx) % 18),
          quantidade_minima: 5,
        });
      }
    }
    const { error: stockErr } = await supabase!
      .from('estoque_unidades')
      .upsert(stockPayloads, { onConflict: 'unidade_id,produto_id', ignoreDuplicates: true });
    if (stockErr) throw new Error(`Erro ao popular estoque_unidades: ${stockErr.message}`);

    // 7. Movimentações de Estoque (40 registros <= 50)
    const movTypes: Array<'ENTRADA' | 'SAIDA_VENDA' | 'TRANSFERENCIA' | 'PERDA' | 'AJUSTE_INVENTARIO'> = [
      'ENTRADA', 'SAIDA_VENDA', 'TRANSFERENCIA', 'AJUSTE_INVENTARIO', 'PERDA',
    ];
    const movPayloads = Array.from({ length: 40 }, (_, i) => {
      const tipo = movTypes[i % movTypes.length];
      const orig = units[i % units.length];
      const dest = tipo === 'TRANSFERENCIA' && units.length > 1 ? units[(i + 1) % units.length] : null;
      return {
        tipo,
        produto_id: insertedProds[i % insertedProds.length].id,
        unidade_origem_id: orig.id,
        unidade_destino_id: dest ? dest.id : null,
        quantidade: (i % 6) + 1,
        motivo:
          tipo === 'ENTRADA'
            ? '[MOCK] Reposição diária da produção'
            : tipo === 'TRANSFERENCIA'
            ? '[MOCK] Transferência entre unidades'
            : tipo === 'SAIDA_VENDA'
            ? '[MOCK] Baixa automática por venda'
            : tipo === 'PERDA'
            ? '[MOCK] Controle de validade vitrine'
            : '[MOCK] Ajuste de inventário semanal',
      };
    });
    const { error: movErr } = await supabase!.from('movimentacoes_estoque').insert(movPayloads);
    if (movErr) throw new Error(`Erro ao popular movimentacoes_estoque: ${movErr.message}`);

    // 8. Ordens de Produção (20 registros <= 50) & 9. Itens de Produção (40 registros <= 50)
    const shifts: ProductionShift[] = ['MANHA', 'TARDE', 'NOITE'];
    const poStatuses: ProductionStatus[] = ['PLANEJADA', 'EM_PREPARO', 'CONCLUIDA'];
    const poPayloads = Array.from({ length: 20 }, (_, i) => {
      const d = new Date(now.getTime() - Math.floor(i / 2) * 24 * 60 * 60 * 1000);
      const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return {
        codigo_ordem: `OP-MOCK-${String(i + 1).padStart(3, '0')}`,
        data_producao: localDate,
        turno: shifts[i % shifts.length],
        status: poStatuses[i % poStatuses.length],
        unidade_id: centralUnit.id,
        observacoes: i % 3 === 0 ? 'Prioridade para entregas da manhã' : null,
        estoque_movimentado: poStatuses[i % poStatuses.length] === 'CONCLUIDA',
      };
    });
    const { data: insertedPOs, error: poErr } = await supabase!
      .from('ordens_producao')
      .insert(poPayloads)
      .select();
    if (poErr || !insertedPOs) throw new Error(`Erro ao popular ordens_producao: ${poErr?.message}`);

    const poItemPayloads: Array<{
      ordem_producao_id: string;
      produto_id: string;
      quantidade_planejada: number;
      quantidade_produzida: number;
      unidade_destino_id: string;
      pedido_origem_id: string | null;
    }> = [];
    insertedPOs.forEach((po, idx) => {
      for (let j = 0; j < 2; j++) {
        const prod = insertedProds[(idx * 2 + j) % insertedProds.length];
        const planned = 4 + ((idx + j) % 8);
        const produced = po.status === 'CONCLUIDA' ? planned : po.status === 'EM_PREPARO' ? Math.floor(planned / 2) : 0;
        poItemPayloads.push({
          ordem_producao_id: po.id,
          produto_id: prod.id,
          quantidade_planejada: planned,
          quantidade_produzida: produced,
          unidade_destino_id: unitPool[(idx + j) % unitPool.length].id,
          pedido_origem_id: insertedOrders[(idx + j) % insertedOrders.length]?.id || null,
        });
      }
    });
    const { error: poItemsErr } = await supabase!.from('itens_producao').insert(poItemPayloads);
    if (poItemsErr) throw new Error(`Erro ao popular itens_producao: ${poItemsErr.message}`);

    return {
      categorias: insertedCats.length,
      produtos: insertedProds.length,
      clientes: insertedCustomers.length,
      pedidos: insertedOrders.length,
      itensPedido: orderItemPayloads.length,
      estoque: stockPayloads.length,
      movimentacoes: movPayloads.length,
      ordensProducao: insertedPOs.length,
      itensProducao: poItemPayloads.length,
    };
  }

  // ==========================================
  // CONFIGURAÇÕES & CARDÁPIO PÚBLICO
  // ==========================================
  static async getAppConfig<T>(chave: string): Promise<T | null> {
    if (!this.isConfigured()) return null;
    const { data, error } = await supabase!
      .from('app_configuracoes')
      .select('valor')
      .eq('chave', chave)
      .maybeSingle();

    if (error) {
      console.warn(`Erro ao carregar configuração (${chave}):`, error);
      return null;
    }
    return (data?.valor as T) ?? null;
  }

  static async saveAppConfig(chave: string, valor: unknown): Promise<void> {
    if (!this.isConfigured()) return;
    const { error } = await supabase!
      .from('app_configuracoes')
      .upsert(
        {
          chave,
          valor,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'chave' }
      );
    if (error) throw error;
  }

  static async getAllAppConfigs(): Promise<Record<string, unknown>> {
    if (!this.isConfigured()) return {};
    const { data, error } = await supabase!
      .from('app_configuracoes')
      .select('chave, valor');
    if (error) {
      console.warn('Erro ao carregar todas as app_configuracoes:', error);
      return {};
    }
    const result: Record<string, unknown> = {};
    for (const row of data || []) {
      if (row.chave) result[String(row.chave)] = row.valor;
    }
    return result;
  }

  static async getDeliveryFeeZones(): Promise<Array<Record<string, unknown>>> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('taxas_entrega_bairros')
      .select('id, bairro, bairro_normalizado, cep_prefixo, unidade_atendimento_id, taxa_entrega, tempo_estimado_minutos, ativo, created_at')
      .order('bairro', { ascending: true });
    if (error) {
      console.warn('Erro ao carregar taxas_entrega_bairros:', error);
      return [];
    }
    return (data || []) as Array<Record<string, unknown>>;
  }

  static async saveDeliveryFeeZones(zones: Array<Record<string, unknown>>): Promise<void> {
    if (!this.isConfigured() || zones.length === 0) return;
    const isUuid = (v: unknown): v is string =>
      typeof v === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

    const payloads = zones
      .filter(z => typeof z.bairro === 'string' && String(z.bairro).trim().length > 0)
      .map(z => {
        const bairro = String(z.bairro).trim();
        const normalized = String(z.bairro_normalizado || bairro)
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .trim();
        const row: Record<string, unknown> = {
          bairro,
          bairro_normalizado: normalized,
          cep_prefixo: z.cep_prefixo ? String(z.cep_prefixo) : null,
          unidade_atendimento_id: isUuid(z.unidade_atendimento_id) ? z.unidade_atendimento_id : null,
          taxa_entrega: Math.max(0, Number(z.taxa_entrega) || 0),
          tempo_estimado_minutos: z.tempo_estimado_minutos !== undefined && z.tempo_estimado_minutos !== null
            ? Math.max(0, Math.round(Number(z.tempo_estimado_minutos) || 0))
            : null,
          ativo: z.ativo !== false,
        };
        if (isUuid(z.id)) row.id = z.id;
        return row;
      });

    if (payloads.length === 0) return;
    const withIds = payloads.filter(p => typeof p.id === 'string');
    const withoutIds = payloads.filter(p => typeof p.id !== 'string');
    if (withIds.length > 0) {
      const { error } = await supabase!
        .from('taxas_entrega_bairros')
        .upsert(withIds, { onConflict: 'id' });
      if (error) throw error;
    }
    if (withoutIds.length > 0) {
      const { error } = await supabase!
        .from('taxas_entrega_bairros')
        .insert(withoutIds);
      if (error) throw error;
    }
  }

  static async getTypedDeliveryFeeZones(): Promise<DeliveryFeeZone[]> {
    const rows = await this.getDeliveryFeeZones();
    return rows.map(r => ({
      id: String(r.id),
      bairro: String(r.bairro || ''),
      bairroNormalizado: String(r.bairro_normalizado || r.bairro || ''),
      cepPrefixo: r.cep_prefixo ? String(r.cep_prefixo) : undefined,
      unidadeAtendimentoId: String(r.unidade_atendimento_id || ''),
      taxaEntrega: Number(r.taxa_entrega || 0),
      tempoEstimadoMinutos: Number(r.tempo_estimado_minutos ?? 45),
      ativo: r.ativo !== false,
      createdAt: r.created_at ? String(r.created_at) : undefined,
    }));
  }

  static async saveDeliveryFeeZone(zone: DeliveryFeeZone): Promise<DeliveryFeeZone> {
    if (!this.isConfigured()) return zone;
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const bairro = zone.bairro.trim();
    const bairroNormalizado = bairro
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

    const cepPrefixo = (zone.cepPrefixo || '').replace(/\D/g, '').trim() || null;

    const payload: Record<string, unknown> = {
      bairro,
      bairro_normalizado: bairroNormalizado,
      cep_prefixo: cepPrefixo,
      unidade_atendimento_id: zone.unidadeAtendimentoId,
      taxa_entrega: Math.max(0, Number(zone.taxaEntrega) || 0),
      tempo_estimado_minutos: Math.max(1, Math.round(Number(zone.tempoEstimadoMinutos) || 45)),
      ativo: zone.ativo !== false,
    };

    const query = isUuid(zone.id)
      ? supabase!
          .from('taxas_entrega_bairros')
          .update(payload)
          .eq('id', zone.id)
          .select('id, bairro, bairro_normalizado, cep_prefixo, unidade_atendimento_id, taxa_entrega, tempo_estimado_minutos, ativo, created_at')
          .single()
      : supabase!
          .from('taxas_entrega_bairros')
          .insert(payload)
          .select('id, bairro, bairro_normalizado, cep_prefixo, unidade_atendimento_id, taxa_entrega, tempo_estimado_minutos, ativo, created_at')
          .single();

    const { data, error } = await query;
    if (error) throw error;
    return {
      id: String(data.id),
      bairro: String(data.bairro || ''),
      bairroNormalizado: String(data.bairro_normalizado || data.bairro || ''),
      cepPrefixo: data.cep_prefixo ? String(data.cep_prefixo) : undefined,
      unidadeAtendimentoId: String(data.unidade_atendimento_id || ''),
      taxaEntrega: Number(data.taxa_entrega || 0),
      tempoEstimadoMinutos: Number(data.tempo_estimado_minutos ?? 45),
      ativo: data.ativo !== false,
      createdAt: data.created_at ? String(data.created_at) : undefined,
    };
  }

  static async deleteDeliveryFeeZone(zoneId: string): Promise<void> {
    if (!this.isConfigured() || zoneId.startsWith('zone-')) return;
    const { error } = await supabase!
      .from('taxas_entrega_bairros')
      .delete()
      .eq('id', zoneId);
    if (error) throw error;
  }

  static async getPublicOrderTracking(token: string): Promise<PublicOrderTracking | null> {
    if (!this.isConfigured()) return null;
    const trimmed = token.trim();
    if (!trimmed) return null;
    const { data, error } = await supabase!.rpc('get_public_order_tracking', {
      p_token: trimmed,
    });
    if (error) throw error;
    if (!data || typeof data !== 'object') return null;

    const r = data as Record<string, any>;
    return {
      numeroPedido: String(r.numero_pedido || ''),
      status: r.status as OrderStatus,
      dataPedido: String(r.data_pedido || ''),
      dataHoraEntrega: String(r.data_hora_entrega || ''),
      dataHoraEntregaFim: r.data_hora_entrega_fim ? String(r.data_hora_entrega_fim) : undefined,
      turnoEntrega: r.turno_entrega ? (String(r.turno_entrega) as DeliveryShift) : undefined,
      tipoEntrega: r.tipo_entrega as PublicOrderTracking['tipoEntrega'],
      clientePrimeiroNome: String(r.cliente_primeiro_nome || 'Cliente'),
      valorSubtotal: Number(r.valor_subtotal || 0),
      taxaEntrega: Number(r.taxa_entrega || 0),
      desconto: Number(r.desconto || 0),
      valorTotal: Number(r.valor_total || 0),
      formaPagamento: (r.forma_pagamento || 'pix') as PaymentMethod,
      bonificado: Boolean(r.bonificado),
      statusPagamento: (r.status_pagamento || 'PENDENTE') as PaymentStatus,
      valorPago: r.valor_pago !== null && r.valor_pago !== undefined ? Number(r.valor_pago) : undefined,
      unidadeOrigemId: String(r.unidade_origem_id || ''),
      unidadeNome: String(r.unidade_nome || 'Beju Caramelos'),
      unidadeEndereco: r.unidade_endereco ? String(r.unidade_endereco) : undefined,
      unidadeCidade: r.unidade_cidade ? String(r.unidade_cidade) : undefined,
      unidadeTelefone: r.unidade_telefone ? String(r.unidade_telefone) : undefined,
      unidadeChavePix: r.unidade_chave_pix ? String(r.unidade_chave_pix) : undefined,
      unidadeRetiradaNome: r.unidade_retirada_nome ? String(r.unidade_retirada_nome) : undefined,
      unidadeRetiradaEndereco: r.unidade_retirada_endereco ? String(r.unidade_retirada_endereco) : undefined,
      unidadeRetiradaCidade: r.unidade_retirada_cidade ? String(r.unidade_retirada_cidade) : undefined,
      itens: Array.isArray(r.itens)
        ? r.itens.map((i: any) => ({
            descricao: String(i.descricao || 'Produto'),
            quantidade: Number(i.quantidade || 0),
            precoUnitario: Number(i.preco_unitario || 0),
            subtotal: Number(i.subtotal || 0),
          }))
        : [],
    };
  }

  static async getPublicReservedStock(unidadeId?: string): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!this.isConfigured()) return map;
    const { data, error } = await supabase!.rpc('get_public_reserved_stock', {
      p_unidade_id: unidadeId || null
    });
    if (error) throw error;

    for (const row of data || []) {
      const uid = row.unidade_id;
      const pid = row.produto_id;
      const qty = Number(row.quantidade_reservada || 0);
      if (uid && pid && qty > 0) {
        map.set(`${uid}::${pid}`, qty);
      }
    }
    return map;
  }

  static async submitPublicMenuOrder(order: Order, customer: Customer): Promise<Order> {
    if (!this.isConfigured()) return order;

    const toIsoTimestamp = (value?: string): string | null => {
      if (!value) return null;
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? value : d.toISOString();
    };

    const { data, error } = await supabase!.rpc('criar_pedido_cardapio', {
      p_unidade_origem_id: order.unidadeOrigemId,
      p_tipo_entrega: order.tipoEntrega,
      p_data_hora_entrega: toIsoTimestamp(order.dataHoraEntrega),
      p_data_hora_entrega_fim: toIsoTimestamp(order.dataHoraEntregaFim),
      p_turno_entrega: order.tipoEntrega === 'DELIVERY' ? (order.turnoEntrega || null) : null,
      p_cliente_nome: customer.nome.trim(),
      p_cliente_telefone: customer.telefone.trim(),
      p_cliente_cep: customer.cep?.trim() || null,
      p_endereco_entrega: (order.enderecoEntrega || customer.endereco || '').trim() || null,
      p_detalhe_entrega: (order.detalheEntrega || customer.detalheEntrega || '').trim() || null,
      p_unidade_retirada_id:
        order.tipoEntrega === 'RETIRADA' ? (order.unidadeRetiradaId || order.unidadeOrigemId) : null,
      p_taxa_entrega: order.tipoEntrega === 'DELIVERY' ? Number(order.taxaEntrega || 0) : 0,
      p_forma_pagamento: order.formaPagamento || 'pix',
      p_troco_para:
        order.formaPagamento === 'dinheiro' && order.trocoPara ? Number(order.trocoPara) : null,
      p_observacoes: order.observacoes?.trim() || null,
      p_itens: (order.itens || []).map(item => ({
        produtoId: item.produtoId,
        quantidade: item.quantidade,
        observacoes: item.observacoes || null
      })),
      p_campanha_codigo: order.campanhaCodigo?.trim() || null,
      p_data_nascimento: customer.dataNascimento?.trim() || null,
      p_aceita_campanhas: Boolean(customer.aceitaCampanhasWhatsapp)
    });

    if (error) throw error;

    return {
      ...order,
      id: data.id,
      numeroPedido: data.numero_pedido,
      trackingToken: data.codigo_rastreio ? String(data.codigo_rastreio) : order.trackingToken,
      status: 'PENDENTE',
      valorSubtotal: Number(data.valor_subtotal),
      taxaEntrega: Number(data.taxa_entrega),
      valorTotal: Number(data.valor_total)
    };
  }

  // ==========================================
  // FINANCEIRO: MEIOS DE PAGAMENTO & CONCILIAÇÃO / NF
  // ==========================================
  static async getFinancialPaymentChannels(): Promise<FinancialPaymentChannel[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('meios_pagamento_financeiro')
      .select('*')
      .order('ordem', { ascending: true })
      .order('nome', { ascending: true });

    if (error) {
      console.error('Erro ao buscar meios de pagamento financeiro:', error);
      throw error;
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      nome: row.nome,
      categoria: (row.categoria || 'OUTROS') as FinancialPaymentCategory,
      exigeNfPadrao: row.exige_nf_padrao !== false,
      unidadeDestinoId: row.unidade_destino_id || undefined,
      ativo: row.ativo !== false,
      ordem: Number(row.ordem ?? 0)
    }));
  }

  static async saveFinancialPaymentChannel(
    channel: FinancialPaymentChannel
  ): Promise<FinancialPaymentChannel> {
    if (!this.isConfigured()) return channel;
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const payload = {
      nome: channel.nome.trim(),
      categoria: channel.categoria || 'OUTROS',
      exige_nf_padrao: channel.exigeNfPadrao !== false,
      unidade_destino_id: isUuid(channel.unidadeDestinoId) ? channel.unidadeDestinoId : null,
      ativo: channel.ativo !== false,
      ordem: Number(channel.ordem ?? 0),
      updated_at: new Date().toISOString()
    };

    const { data, error } = isUuid(channel.id)
      ? await supabase!
          .from('meios_pagamento_financeiro')
          .update(payload)
          .eq('id', channel.id)
          .select()
          .single()
      : await supabase!
          .from('meios_pagamento_financeiro')
          .upsert(payload, { onConflict: 'nome' })
          .select()
          .single();

    if (error) throw error;

    return {
      id: data.id,
      nome: data.nome,
      categoria: (data.categoria || 'OUTROS') as FinancialPaymentCategory,
      exigeNfPadrao: data.exige_nf_padrao !== false,
      unidadeDestinoId: data.unidade_destino_id || undefined,
      ativo: data.ativo !== false,
      ordem: Number(data.ordem ?? 0)
    };
  }

  static async deleteFinancialPaymentChannel(channelId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(channelId);
    if (!isUuid) return;

    const { error } = await supabase!
      .from('meios_pagamento_financeiro')
      .delete()
      .eq('id', channelId);
    if (error) throw error;
  }

  static async getOrderFinancialRecords(): Promise<OrderFinancialRecord[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('financeiro_pedidos')
      .select('*')
      .order('updated_at', { ascending: false });

    if (error) {
      console.error('Erro ao buscar registros financeiros dos pedidos:', error);
      throw error;
    }

    return (data || []).map((row: any) => ({
      id: row.id,
      pedidoId: row.pedido_id,
      conciliacaoStatus: (row.conciliacao_status || 'PENDENTE') as ReconciliationStatus,
      meioPagamentoId: row.meio_pagamento_id || undefined,
      meioPagamentoNome: row.meio_pagamento_nome || undefined,
      dataPagamento: row.data_pagamento || undefined,
      dataExtrato: row.data_extrato || undefined,
      valorConciliado: Number(row.valor_conciliado ?? 0),
      lancamentos: Array.isArray(row.lancamentos)
        ? (row.lancamentos as OrderFinancialPaymentEntry[])
        : [],
      referenciaExtrato: row.referencia_extrato || undefined,
      nfStatus: (row.nf_status || 'PENDENTE') as InvoiceStatus,
      nfDataEmissao: row.nf_data_emissao || undefined,
      nfObservacoes: row.nf_observacoes || undefined,
      observacoes: row.observacoes || undefined,
      atualizadoPor: row.atualizado_por || undefined,
      updatedAt: row.updated_at || undefined
    }));
  }

  static async saveOrderFinancialRecord(
    record: OrderFinancialRecord
  ): Promise<OrderFinancialRecord> {
    if (!this.isConfigured()) return record;
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    if (!isUuid(record.pedidoId)) {
      return record;
    }

    const payload = {
      pedido_id: record.pedidoId,
      conciliacao_status: record.conciliacaoStatus || 'PENDENTE',
      meio_pagamento_id: isUuid(record.meioPagamentoId) ? record.meioPagamentoId : null,
      meio_pagamento_nome: record.meioPagamentoNome?.trim() || null,
      data_pagamento: record.dataPagamento || null,
      data_extrato: record.dataExtrato || null,
      valor_conciliado: Number((record.valorConciliado || 0).toFixed(2)),
      lancamentos: Array.isArray(record.lancamentos) ? record.lancamentos : [],
      referencia_extrato: record.referenciaExtrato?.trim() || null,
      nf_status: record.nfStatus || 'PENDENTE',
      nf_data_emissao: record.nfDataEmissao || null,
      nf_observacoes: record.nfObservacoes?.trim() || null,
      observacoes: record.observacoes?.trim() || null,
      atualizado_por: record.atualizadoPor?.trim() || null,
      updated_at: new Date().toISOString()
    };

    const { data, error } = await supabase!
      .from('financeiro_pedidos')
      .upsert(payload, { onConflict: 'pedido_id' })
      .select()
      .single();

    if (error) throw error;

    return {
      id: data.id,
      pedidoId: data.pedido_id,
      conciliacaoStatus: (data.conciliacao_status || 'PENDENTE') as ReconciliationStatus,
      meioPagamentoId: data.meio_pagamento_id || undefined,
      meioPagamentoNome: data.meio_pagamento_nome || undefined,
      dataPagamento: data.data_pagamento || undefined,
      dataExtrato: data.data_extrato || undefined,
      valorConciliado: Number(data.valor_conciliado ?? 0),
      lancamentos: Array.isArray(data.lancamentos)
        ? (data.lancamentos as OrderFinancialPaymentEntry[])
        : [],
      referenciaExtrato: data.referencia_extrato || undefined,
      nfStatus: (data.nf_status || 'PENDENTE') as InvoiceStatus,
      nfDataEmissao: data.nf_data_emissao || undefined,
      nfObservacoes: data.nf_observacoes || undefined,
      observacoes: data.observacoes || undefined,
      atualizadoPor: data.atualizado_por || undefined,
      updatedAt: data.updated_at || undefined
    };
  }

  // ==========================================
  // AUTENTICAÇÃO COM SUPABASE AUTH
  // ==========================================
  static async getCurrentUser() {
    if (!this.isConfigured()) return null;
    const { data: { user }, error } = await supabase!.auth.getUser();
    if (error) return null;
    return user;
  }

  static async signInOperator(
    email: string,
    password: string
  ): Promise<{ authUser: any; profile: UserProfile | null }> {
    if (!this.isConfigured()) throw new Error('Supabase não configurado');
    const normalizedEmail = email.trim().toLowerCase();

    // 1. Standard Supabase Auth password sign-in
    const { data: pwData, error: pwError } = await supabase!.auth.signInWithPassword({
      email: normalizedEmail,
      password
    });
    if (!pwError && pwData?.user) {
      return { authUser: pwData.user, profile: null };
    }

    // 2. Deployed Edge Function path (provisions Auth + verifies bcrypt credential)
    try {
      const { data: fnData, error: fnErr } = await supabase!.functions.invoke('operator-auth', {
        body: { action: 'login', email: normalizedEmail, password }
      });

      if (!fnErr && fnData?.ok) {
        const signIn2 = await supabase!.auth.signInWithPassword({
          email: normalizedEmail,
          password
        });
        if (!signIn2.error && signIn2.data?.user) {
          return { authUser: signIn2.data.user, profile: null };
        }
      }
      if (fnData && fnData.ok === false) {
        throw new Error(fnData.message || 'E-mail ou senha numérica de 8 dígitos incorretos.');
      }
    } catch (fnCatchErr: any) {
      const msg = String(fnCatchErr?.message || '');
      if (
        msg &&
        !msg.includes('Failed to send') &&
        !msg.includes('FunctionsFetchError') &&
        !msg.includes('404')
      ) {
        throw fnCatchErr;
      }
    }

    throw new Error('E-mail ou senha numérica de 8 dígitos incorretos.');
  }

  static async verifyCurrentOperatorPin(email: string, pin: string): Promise<boolean> {
    if (!this.isConfigured()) return false;
    const trimmedPin = pin.trim();
    try {
      const { data: fnData, error: fnErr } = await supabase!.functions.invoke('operator-auth', {
        body: { action: 'verify_pin', pin: trimmedPin }
      });
      if (!fnErr && typeof fnData?.valid === 'boolean') {
        return Boolean(fnData.valid);
      }
      if (fnErr) {
        const msg = String((fnErr as any)?.message || '');
        const isUnreachable =
          msg.includes('Failed to send') ||
          msg.includes('FunctionsFetchError') ||
          msg.includes('404');
        if (!isUnreachable) {
          return false;
        }
      } else {
        return false;
      }
    } catch {
      // Fall back to authenticated RPC only if operator-auth is unreachable
    }

    const { data, error } = await supabase!.rpc('verificar_pin_operador', {
      p_email: email.trim().toLowerCase(),
      p_pin: trimmedPin
    });
    if (error) {
      console.error('Erro ao verificar PIN do operador:', error);
      return false;
    }
    return Boolean(data);
  }

  static async signInWithPassword(email: string, password: string) {
    if (!this.isConfigured()) throw new Error('Supabase não configurado');
    const { data, error } = await supabase!.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }

  static async signOut() {
    if (!this.isConfigured()) return;
    await supabase!.auth.signOut();
  }

  // ==========================================
  // CONCILIAÇÃO BANCÁRIA (EXTRATOS & PERÍODOS)
  // ==========================================
  static async getStatementEntries(competencia?: string): Promise<BankStatementEntry[]> {
    if (!this.isConfigured()) return [];

    let query = supabase!
      .from('extrato_lancamentos')
      .select(
        'id, lote_id, competencia, canal_id, canal_nome, data_extrato, descricao, pagador_nome, referencia_nsu, valor_bruto, valor_taxa, valor_liquido, status, conciliado_por, conciliado_em, ignorado_por, ignorado_em, motivo_ignorado, fingerprint_hash, created_at, updated_at'
      )
      .order('data_extrato', { ascending: false })
      .order('created_at', { ascending: false });

    if (competencia) {
      query = query.eq('competencia', competencia);
    }

    const { data: rows, error } = await query;
    if (error) {
      console.warn('Erro ao carregar extrato_lancamentos:', error);
      return [];
    }

    const entryIds = (rows || []).map(r => r.id).filter(Boolean);
    const linksByEntryId = new Map<string, StatementAllocation[]>();

    if (entryIds.length > 0) {
      const { data: linkRows, error: linkErr } = await supabase!
        .from('extrato_conciliacao_vinculos')
        .select('extrato_lancamento_id, pedido_id, valor_alocado')
        .in('extrato_lancamento_id', entryIds);

      if (linkErr) {
        console.warn('Erro ao carregar extrato_conciliacao_vinculos:', linkErr);
      } else {
        for (const l of linkRows || []) {
          const eid = String(l.extrato_lancamento_id);
          const list = linksByEntryId.get(eid) || [];
          list.push({
            orderId: String(l.pedido_id),
            amount: Number(l.valor_alocado) || 0,
          });
          linksByEntryId.set(eid, list);
        }
      }
    }

    return (rows || []).map(r => {
      const allocations = linksByEntryId.get(String(r.id)) || [];
      return {
        id: String(r.id),
        loteId: r.lote_id ? String(r.lote_id) : undefined,
        competencia: String(r.competencia),
        canalId: r.canal_id ? String(r.canal_id) : undefined,
        canalNome: String(r.canal_nome),
        dataExtrato: String(r.data_extrato),
        descricao: String(r.descricao || ''),
        pagadorNome: String(r.pagador_nome || ''),
        referenciaNsu: String(r.referencia_nsu || ''),
        valorBruto: Number(r.valor_bruto) || 0,
        valorTaxa: Number(r.valor_taxa) || 0,
        valorLiquido: Number(r.valor_liquido) || 0,
        status: (r.status || 'PENDENTE') as StatementEntryStatus,
        conciliadoPor: r.conciliado_por ? String(r.conciliado_por) : undefined,
        conciliadoEm: r.conciliado_em ? String(r.conciliado_em) : undefined,
        ignoradoPor: r.ignorado_por ? String(r.ignorado_por) : undefined,
        ignoradoEm: r.ignorado_em ? String(r.ignorado_em) : undefined,
        motivoIgnorado: r.motivo_ignorado ? String(r.motivo_ignorado) : undefined,
        fingerprintHash: String(r.fingerprint_hash),
        linkedOrderIds: allocations.map(a => a.orderId),
        allocations,
        createdAt: r.created_at ? String(r.created_at) : undefined,
        updatedAt: r.updated_at ? String(r.updated_at) : undefined,
      };
    });
  }

  static async saveStatementBatchWithEntries(
    batch: Omit<StatementImportBatch, 'id' | 'createdAt'>,
    entries: Array<{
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
      fingerprintHash: string;
    }>
  ): Promise<{
    batchId?: string;
    insertedEntries: BankStatementEntry[];
    duplicateCount: number;
  }> {
    if (!this.isConfigured() || entries.length === 0) {
      return { insertedEntries: [], duplicateCount: 0 };
    }

    const hashes = Array.from(new Set(entries.map(e => e.fingerprintHash)));
    const { data: existingRows, error: checkErr } = await supabase!
      .from('extrato_lancamentos')
      .select('fingerprint_hash')
      .in('fingerprint_hash', hashes);
    if (checkErr) throw checkErr;

    const seenHashes = new Set((existingRows || []).map(r => String(r.fingerprint_hash)));
    const toInsert: typeof entries = [];
    for (const entry of entries) {
      if (seenHashes.has(entry.fingerprintHash)) continue;
      seenHashes.add(entry.fingerprintHash);
      toInsert.push(entry);
    }
    const duplicateCount = entries.length - toInsert.length;

    const { data: batchData, error: batchErr } = await supabase!
      .from('extratos_importados')
      .insert({
        canal_id: batch.canalId || null,
        canal_nome: batch.canalNome,
        arquivo_nome: batch.arquivoNome,
        formato: batch.formato as StatementFormat,
        periodo_inicio: batch.periodoInicio || null,
        periodo_fim: batch.periodoFim || null,
        total_linhas: batch.totalLinhas,
        linhas_novas: toInsert.length,
        linhas_duplicadas: duplicateCount,
        importado_por: batch.importadoPor || null,
      })
      .select('id')
      .single();
    if (batchErr) throw batchErr;

    const batchId = String(batchData.id);
    if (toInsert.length === 0) {
      return { batchId, insertedEntries: [], duplicateCount };
    }

    const payload = toInsert.map(e => ({
      lote_id: batchId,
      competencia: e.competencia,
      canal_id: e.canalId || null,
      canal_nome: e.canalNome,
      data_extrato: e.dataExtrato,
      descricao: e.descricao,
      pagador_nome: e.pagadorNome,
      referencia_nsu: e.referenciaNsu,
      valor_bruto: e.valorBruto,
      valor_taxa: e.valorTaxa,
      valor_liquido: e.valorLiquido,
      status: 'PENDENTE',
      fingerprint_hash: e.fingerprintHash,
    }));

    const { data: insertedRows, error: insErr } = await supabase!
      .from('extrato_lancamentos')
      .insert(payload)
      .select(
        'id, lote_id, competencia, canal_id, canal_nome, data_extrato, descricao, pagador_nome, referencia_nsu, valor_bruto, valor_taxa, valor_liquido, status, fingerprint_hash, created_at, updated_at'
      );
    if (insErr) throw insErr;

    const insertedEntries: BankStatementEntry[] = (insertedRows || []).map(r => ({
      id: String(r.id),
      loteId: r.lote_id ? String(r.lote_id) : undefined,
      competencia: String(r.competencia),
      canalId: r.canal_id ? String(r.canal_id) : undefined,
      canalNome: String(r.canal_nome),
      dataExtrato: String(r.data_extrato),
      descricao: String(r.descricao || ''),
      pagadorNome: String(r.pagador_nome || ''),
      referenciaNsu: String(r.referencia_nsu || ''),
      valorBruto: Number(r.valor_bruto) || 0,
      valorTaxa: Number(r.valor_taxa) || 0,
      valorLiquido: Number(r.valor_liquido) || 0,
      status: (r.status || 'PENDENTE') as StatementEntryStatus,
      fingerprintHash: String(r.fingerprint_hash),
      linkedOrderIds: [],
      allocations: [],
      createdAt: r.created_at ? String(r.created_at) : undefined,
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
    }));

    return { batchId, insertedEntries, duplicateCount };
  }

  static async getStatementImportBatches(): Promise<StatementImportBatch[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('extratos_importados')
      .select(
        'id, canal_id, canal_nome, arquivo_nome, formato, periodo_inicio, periodo_fim, total_linhas, linhas_novas, linhas_duplicadas, importado_por, created_at'
      )
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Erro ao carregar extratos_importados:', error);
      return [];
    }

    return (data || []).map(r => ({
      id: String(r.id),
      canalId: r.canal_id ? String(r.canal_id) : undefined,
      canalNome: String(r.canal_nome || ''),
      arquivoNome: String(r.arquivo_nome || ''),
      formato: (r.formato || 'CSV') as StatementFormat,
      periodoInicio: r.periodo_inicio ? String(r.periodo_inicio) : undefined,
      periodoFim: r.periodo_fim ? String(r.periodo_fim) : undefined,
      totalLinhas: Number(r.total_linhas) || 0,
      linhasNovas: Number(r.linhas_novas) || 0,
      linhasDuplicadas: Number(r.linhas_duplicadas) || 0,
      importadoPor: r.importado_por ? String(r.importado_por) : undefined,
      createdAt: r.created_at ? String(r.created_at) : undefined,
    }));
  }

  static async deleteStatementImportBatch(
    loteId: string
  ): Promise<{ deletedEntriesCount: number }> {
    if (!this.isConfigured()) return { deletedEntriesCount: 0 };

    // 1. Server-side integrity guard: never delete a batch with reconciled/linked entries or closed periods
    const { data: batchRows, error: fetchErr } = await supabase!
      .from('extrato_lancamentos')
      .select('id, status, competencia')
      .eq('lote_id', loteId);
    if (fetchErr) throw fetchErr;

    const entries = batchRows || [];
    const touchedCompetencias = new Set<string>();
    entries.forEach(r => {
      const comp = r.competencia ? String(r.competencia).trim() : '';
      if (/^\d{4}-\d{2}$/.test(comp)) touchedCompetencias.add(comp);
    });

    if (touchedCompetencias.size === 0) {
      const { data: batchHeader, error: headerErr } = await supabase!
        .from('extratos_importados')
        .select('periodo_inicio, periodo_fim, created_at')
        .eq('id', loteId)
        .maybeSingle();
      if (headerErr) throw headerErr;
      if (batchHeader) {
        const candidates = [
          extractLocalDateYyyyMmDd(batchHeader.periodo_inicio ? String(batchHeader.periodo_inicio) : '').slice(0, 7),
          extractLocalDateYyyyMmDd(batchHeader.periodo_fim ? String(batchHeader.periodo_fim) : '').slice(0, 7),
          extractLocalDateYyyyMmDd(batchHeader.created_at ? String(batchHeader.created_at) : '').slice(0, 7),
        ];
        candidates.forEach(c => {
          if (/^\d{4}-\d{2}$/.test(c)) touchedCompetencias.add(c);
        });
      }
    }

    if (touchedCompetencias.size > 0) {
      const { data: lockedPeriods, error: lockErr } = await supabase!
        .from('conciliacao_periodos_fechados')
        .select('competencia, status')
        .in('competencia', Array.from(touchedCompetencias))
        .eq('status', 'FECHADO');
      if (lockErr) throw lockErr;
      if ((lockedPeriods || []).length > 0) {
        const months = (lockedPeriods || []).map(p => String(p.competencia)).join(', ');
        throw new Error(
          `Não é possível excluir este lote pois a competência ${months} está fechada. Reabra o período primeiro.`
        );
      }
    }

    const hasReconciledStatus = entries.some(
      r => r.status === 'CONCILIADO' || r.status === 'PARCIAL'
    );
    if (hasReconciledStatus) {
      throw new Error(
        'Não é possível excluir este lote pois ele já possui lançamento(s) conciliado(s). Desfaça as conciliações primeiro.'
      );
    }

    const entryIds = entries.map(r => String(r.id)).filter(Boolean);
    if (entryIds.length > 0) {
      const { data: linkRows, error: linkErr } = await supabase!
        .from('extrato_conciliacao_vinculos')
        .select('id')
        .in('extrato_lancamento_id', entryIds)
        .limit(1);
      if (linkErr) throw linkErr;
      if ((linkRows || []).length > 0) {
        throw new Error(
          'Não é possível excluir este lote pois ele já possui lançamento(s) conciliado(s). Desfaça as conciliações primeiro.'
        );
      }

      // Delete entries BEFORE deleting batch header (FK lote_id is ON DELETE SET NULL)
      const { error: delEntriesErr } = await supabase!
        .from('extrato_lancamentos')
        .delete()
        .eq('lote_id', loteId);
      if (delEntriesErr) throw delEntriesErr;
    }

    const { error: delBatchErr } = await supabase!
      .from('extratos_importados')
      .delete()
      .eq('id', loteId);
    if (delBatchErr) throw delBatchErr;

    return { deletedEntriesCount: entryIds.length };
  }

  static async confirmStatementReconciliation(params: {
    statementIds: string[];
    links: Array<{ statementId: string; orderId: string; amount: number }>;
    operatorName: string;
  }): Promise<void> {
    if (!this.isConfigured() || params.statementIds.length === 0) return;
    const nowIso = new Date().toISOString();

    if (params.links.length > 0) {
      const linkPayloads = params.links.map(l => ({
        extrato_lancamento_id: l.statementId,
        pedido_id: l.orderId,
        valor_alocado: Number(l.amount.toFixed(2)),
        conciliado_por: params.operatorName,
        conciliado_em: nowIso,
      }));
      const { error: linkErr } = await supabase!
        .from('extrato_conciliacao_vinculos')
        .upsert(linkPayloads, { onConflict: 'extrato_lancamento_id,pedido_id' });
      if (linkErr) throw linkErr;
    }

    const { error: stErr } = await supabase!
      .from('extrato_lancamentos')
      .update({
        status: 'CONCILIADO',
        conciliado_por: params.operatorName,
        conciliado_em: nowIso,
        updated_at: nowIso,
      })
      .in('id', params.statementIds);
    if (stErr) throw stErr;
  }

  static async ignoreStatementEntries(
    statementIds: string[],
    reason: string,
    operatorName: string
  ): Promise<void> {
    if (!this.isConfigured() || statementIds.length === 0) return;
    const nowIso = new Date().toISOString();
    const { error } = await supabase!
      .from('extrato_lancamentos')
      .update({
        status: 'IGNORADO',
        motivo_ignorado: reason,
        ignorado_por: operatorName,
        ignorado_em: nowIso,
        updated_at: nowIso,
      })
      .in('id', statementIds);
    if (error) throw error;
  }

  static async revertStatementEntry(statementId: string): Promise<void> {
    if (!this.isConfigured()) return;
    const { error: delErr } = await supabase!
      .from('extrato_conciliacao_vinculos')
      .delete()
      .eq('extrato_lancamento_id', statementId);
    if (delErr) throw delErr;

    const { error: updErr } = await supabase!
      .from('extrato_lancamentos')
      .update({
        status: 'PENDENTE',
        conciliado_por: null,
        conciliado_em: null,
        ignorado_por: null,
        ignorado_em: null,
        motivo_ignorado: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', statementId);
    if (updErr) throw updErr;
  }

  static async getReconciliationPeriodLocks(): Promise<ReconciliationPeriodLock[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('conciliacao_periodos_fechados')
      .select('id, competencia, status, fechado_por, fechado_em, reaberto_por, reaberto_em, resumo_snapshot')
      .order('competencia', { ascending: false });
    if (error) {
      console.warn('Erro ao carregar conciliacao_periodos_fechados:', error);
      return [];
    }
    return (data || []).map(r => ({
      id: String(r.id),
      competencia: String(r.competencia),
      status: (r.status || 'ABERTO') as 'ABERTO' | 'FECHADO',
      fechadoPor: r.fechado_por ? String(r.fechado_por) : undefined,
      fechadoEm: r.fechado_em ? String(r.fechado_em) : undefined,
      reabertoPor: r.reaberto_por ? String(r.reaberto_por) : undefined,
      reabertoEm: r.reaberto_em ? String(r.reaberto_em) : undefined,
      resumoSnapshot: (r.resumo_snapshot as Record<string, unknown>) || undefined,
    }));
  }

  static async lockReconciliationPeriod(
    competencia: string,
    operatorName: string,
    resumoSnapshot?: Record<string, unknown>
  ): Promise<ReconciliationPeriodLock> {
    const nowIso = new Date().toISOString();
    const fallback: ReconciliationPeriodLock = {
      competencia,
      status: 'FECHADO',
      fechadoPor: operatorName,
      fechadoEm: nowIso,
      resumoSnapshot,
    };
    if (!this.isConfigured()) return fallback;

    const { data, error } = await supabase!
      .from('conciliacao_periodos_fechados')
      .upsert(
        {
          competencia,
          status: 'FECHADO',
          fechado_por: operatorName,
          fechado_em: nowIso,
          resumo_snapshot: resumoSnapshot || null,
          updated_at: nowIso,
        },
        { onConflict: 'competencia' }
      )
      .select('id, competencia, status, fechado_por, fechado_em, reaberto_por, reaberto_em, resumo_snapshot')
      .single();
    if (error) throw error;

    return {
      id: String(data.id),
      competencia: String(data.competencia),
      status: 'FECHADO',
      fechadoPor: data.fechado_por ? String(data.fechado_por) : undefined,
      fechadoEm: data.fechado_em ? String(data.fechado_em) : undefined,
      reabertoPor: data.reaberto_por ? String(data.reaberto_por) : undefined,
      reabertoEm: data.reaberto_em ? String(data.reaberto_em) : undefined,
      resumoSnapshot: (data.resumo_snapshot as Record<string, unknown>) || undefined,
    };
  }

  static async unlockReconciliationPeriod(
    competencia: string,
    operatorName: string
  ): Promise<ReconciliationPeriodLock> {
    const nowIso = new Date().toISOString();
    const fallback: ReconciliationPeriodLock = {
      competencia,
      status: 'ABERTO',
      reabertoPor: operatorName,
      reabertoEm: nowIso,
    };
    if (!this.isConfigured()) return fallback;

    const { data, error } = await supabase!
      .from('conciliacao_periodos_fechados')
      .update({
        status: 'ABERTO',
        reaberto_por: operatorName,
        reaberto_em: nowIso,
        updated_at: nowIso,
      })
      .eq('competencia', competencia)
      .select('id, competencia, status, fechado_por, fechado_em, reaberto_por, reaberto_em, resumo_snapshot')
      .single();
    if (error) throw error;

    return {
      id: String(data.id),
      competencia: String(data.competencia),
      status: 'ABERTO',
      fechadoPor: data.fechado_por ? String(data.fechado_por) : undefined,
      fechadoEm: data.fechado_em ? String(data.fechado_em) : undefined,
      reabertoPor: data.reaberto_por ? String(data.reaberto_por) : undefined,
      reabertoEm: data.reaberto_em ? String(data.reaberto_em) : undefined,
      resumoSnapshot: (data.resumo_snapshot as Record<string, unknown>) || undefined,
    };
  }

  // ==========================================
  // MURAL DE AVISOS (HISTÓRICO DE ATIVIDADE)
  // ==========================================
  static async getActivityNotices(days = 7): Promise<ActivityNoticeEvent[]> {
    if (!this.isConfigured()) return [];
    try {
      const sinceIso = new Date(Date.now() - Math.max(1, days) * 86400000).toISOString();
      const { data, error } = await supabase!
        .from('avisos_atividade')
        .select('id, tipo, severidade, titulo, mensagem, ator_nome, unidade_id, referencia_id, metadata, created_at')
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .limit(120);

      if (error) {
        console.warn('Falha ao buscar avisos_atividade:', error);
        return [];
      }

      return (data || []).map((row: any) => ({
        id: String(row.id),
        tipo: String(row.tipo || 'OUTRO') as ActivityNoticeType,
        severidade: (row.severidade || 'INFO') as ActivityNoticeSeverity,
        titulo: String(row.titulo || ''),
        mensagem: String(row.mensagem || ''),
        atorNome: String(row.ator_nome || 'Equipe'),
        unidadeId: row.unidade_id ? String(row.unidade_id) : undefined,
        referenciaId: row.referencia_id ? String(row.referencia_id) : undefined,
        metadata: (row.metadata as Record<string, unknown>) || undefined,
        createdAt: String(row.created_at || new Date().toISOString()),
      }));
    } catch (err) {
      console.warn('Erro ao consultar avisos_atividade:', err);
      return [];
    }
  }

  static async logActivityNotice(
    event: Omit<ActivityNoticeEvent, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ): Promise<ActivityNoticeEvent | null> {
    if (!this.isConfigured()) return null;
    try {
      const isUuid = (v?: string) =>
        Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

      const { data, error } = await supabase!
        .from('avisos_atividade')
        .insert({
          tipo: event.tipo,
          severidade: event.severidade || 'INFO',
          titulo: event.titulo,
          mensagem: event.mensagem,
          ator_nome: event.atorNome || 'Equipe',
          unidade_id: isUuid(event.unidadeId) ? event.unidadeId : null,
          referencia_id: event.referenciaId || null,
          metadata: event.metadata || {},
        })
        .select('id, tipo, severidade, titulo, mensagem, ator_nome, unidade_id, referencia_id, metadata, created_at')
        .single();

      if (error || !data) {
        console.warn('Falha ao gravar aviso de atividade:', error);
        return null;
      }

      return {
        id: String(data.id),
        tipo: String(data.tipo) as ActivityNoticeType,
        severidade: (data.severidade || 'INFO') as ActivityNoticeSeverity,
        titulo: String(data.titulo),
        mensagem: String(data.mensagem),
        atorNome: String(data.ator_nome || 'Equipe'),
        unidadeId: data.unidade_id ? String(data.unidade_id) : undefined,
        referenciaId: data.referencia_id ? String(data.referencia_id) : undefined,
        metadata: (data.metadata as Record<string, unknown>) || undefined,
        createdAt: String(data.created_at),
      };
    } catch (err) {
      console.warn('Erro ao gravar aviso de atividade:', err);
      return null;
    }
  }

  // ==========================================
  // CRM (OPORTUNIDADES / FUNIL E INTERAÇÕES)
  // ==========================================
  static async getCrmLeads(): Promise<CrmLead[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('crm_leads')
      .select('*')
      .order('ultimo_contato_em', { ascending: false });

    if (error) {
      console.warn('Falha ao buscar crm_leads:', error);
      return [];
    }

    return (data || []).map((l: any) => ({
      id: String(l.id),
      clienteId: l.cliente_id ? String(l.cliente_id) : undefined,
      unidadeId: String(l.unidade_id),
      titulo: String(l.titulo || ''),
      clienteNome: String(l.cliente_nome || ''),
      clienteTelefone: String(l.cliente_telefone || ''),
      origem: (l.origem || 'WHATSAPP') as CrmLeadOrigin,
      etapa: String(l.etapa || 'NOVO_CONTATO'),
      valorEstimado: Number(l.valor_estimado || 0),
      dataEvento: l.data_evento || undefined,
      temperatura: (l.temperatura || 'MORNO') as CrmLeadTemperature,
      motivoPerda: l.motivo_perda || undefined,
      pedidoConvertidoId: l.pedido_convertido_id ? String(l.pedido_convertido_id) : undefined,
      ultimoContatoEm: String(l.ultimo_contato_em || l.created_at || new Date().toISOString()),
      responsavelNome: l.responsavel_nome || undefined,
      observacoes: l.observacoes || undefined,
      createdAt: String(l.created_at || new Date().toISOString()),
      updatedAt: l.updated_at ? String(l.updated_at) : undefined,
    }));
  }

  static async saveCrmLead(lead: CrmLead): Promise<CrmLead> {
    if (!this.isConfigured()) return lead;
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const payload: Record<string, any> = {
      ...(isUuid(lead.id) ? { id: lead.id } : {}),
      cliente_id: isUuid(lead.clienteId) ? lead.clienteId : null,
      unidade_id: lead.unidadeId,
      titulo: lead.titulo.trim(),
      cliente_nome: lead.clienteNome.trim(),
      cliente_telefone: lead.clienteTelefone.trim(),
      origem: lead.origem || 'WHATSAPP',
      etapa: lead.etapa || 'NOVO_CONTATO',
      valor_estimado: Math.max(0, Number(lead.valorEstimado) || 0),
      data_evento: lead.dataEvento || null,
      temperatura: lead.temperatura || 'MORNO',
      motivo_perda: lead.motivoPerda || null,
      pedido_convertido_id: isUuid(lead.pedidoConvertidoId) ? lead.pedidoConvertidoId : null,
      ultimo_contato_em: lead.ultimoContatoEm || new Date().toISOString(),
      responsavel_nome: lead.responsavelNome || null,
      observacoes: lead.observacoes || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase!
      .from('crm_leads')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;
    return {
      id: String(data.id),
      clienteId: data.cliente_id ? String(data.cliente_id) : undefined,
      unidadeId: String(data.unidade_id),
      titulo: String(data.titulo),
      clienteNome: String(data.cliente_nome),
      clienteTelefone: String(data.cliente_telefone),
      origem: (data.origem || 'WHATSAPP') as CrmLeadOrigin,
      etapa: String(data.etapa),
      valorEstimado: Number(data.valor_estimado || 0),
      dataEvento: data.data_evento || undefined,
      temperatura: (data.temperatura || 'MORNO') as CrmLeadTemperature,
      motivoPerda: data.motivo_perda || undefined,
      pedidoConvertidoId: data.pedido_convertido_id ? String(data.pedido_convertido_id) : undefined,
      ultimoContatoEm: String(data.ultimo_contato_em || data.created_at),
      responsavelNome: data.responsavel_nome || undefined,
      observacoes: data.observacoes || undefined,
      createdAt: String(data.created_at),
      updatedAt: data.updated_at ? String(data.updated_at) : undefined,
    };
  }

  static async deleteCrmLead(leadId: string): Promise<void> {
    if (!this.isConfigured() || leadId.startsWith('lead-')) return;
    const { error } = await supabase!.from('crm_leads').delete().eq('id', leadId);
    if (error) throw error;
  }

  static async getCrmInteractions(): Promise<CrmInteraction[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('crm_interacoes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Falha ao buscar crm_interacoes:', error);
      return [];
    }

    return (data || []).map((i: any) => ({
      id: String(i.id),
      clienteId: String(i.cliente_id),
      leadId: i.lead_id ? String(i.lead_id) : undefined,
      tipo: String(i.tipo),
      canal: String(i.canal || 'WHATSAPP'),
      campanhaCodigo: i.campanha_codigo || undefined,
      mensagemResumo: i.mensagem_resumo || undefined,
      csatNota: i.csat_nota !== null && i.csat_nota !== undefined ? Number(i.csat_nota) : undefined,
      operadorNome: String(i.operador_nome || 'Equipe'),
      createdAt: String(i.created_at || new Date().toISOString()),
    }));
  }

  static async saveCrmInteraction(interaction: CrmInteraction): Promise<CrmInteraction> {
    if (!this.isConfigured()) return interaction;
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const payload: Record<string, any> = {
      ...(isUuid(interaction.id) ? { id: interaction.id } : {}),
      cliente_id: interaction.clienteId,
      lead_id: isUuid(interaction.leadId) ? interaction.leadId : null,
      tipo: interaction.tipo,
      canal: interaction.canal || 'WHATSAPP',
      campanha_codigo: interaction.campanhaCodigo || null,
      mensagem_resumo: interaction.mensagemResumo || null,
      csat_nota:
        typeof interaction.csatNota === 'number' && interaction.csatNota >= 1 && interaction.csatNota <= 5
          ? interaction.csatNota
          : null,
      operador_nome: interaction.operadorNome || 'Equipe',
    };

    const { data, error } = await supabase!
      .from('crm_interacoes')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;
    return {
      id: String(data.id),
      clienteId: String(data.cliente_id),
      leadId: data.lead_id ? String(data.lead_id) : undefined,
      tipo: String(data.tipo),
      canal: String(data.canal || 'WHATSAPP'),
      campanhaCodigo: data.campanha_codigo || undefined,
      mensagemResumo: data.mensagem_resumo || undefined,
      csatNota:
        data.csat_nota !== null && data.csat_nota !== undefined ? Number(data.csat_nota) : undefined,
      operadorNome: String(data.operador_nome || 'Equipe'),
      createdAt: String(data.created_at),
    };
  }

  static async deleteCrmInteraction(interactionId: string): Promise<void> {
    if (!this.isConfigured() || interactionId.startsWith('crm-int-')) return;
    const { error } = await supabase!.from('crm_interacoes').delete().eq('id', interactionId);
    if (error) throw error;
  }

  // ==========================================
  // CRM PROSPECTS & OUTREACH QUEUE
  // ==========================================
  private static mapProspectRow(row: any): CrmProspect {
    return {
      id: String(row.id),
      nome: String(row.nome || ''),
      telefone: String(row.telefone || ''),
      telefoneNormalizado: String(row.telefone_normalizado || ''),
      loteOrigem: String(row.lote_origem || 'Manual'),
      status: (row.status || 'NAO_CONTATADO') as CrmProspectStatus,
      templateId: row.template_id ? String(row.template_id) : undefined,
      ultimoContatoEm: row.ultimo_contato_em ? String(row.ultimo_contato_em) : undefined,
      leadConvertidoId: row.lead_convertido_id ? String(row.lead_convertido_id) : undefined,
      clienteExistenteId: row.cliente_existente_id ? String(row.cliente_existente_id) : undefined,
      observacoes: row.observacoes ? String(row.observacoes) : undefined,
      criadoPor: row.criado_por ? String(row.criado_por) : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
      updatedAt: row.updated_at ? String(row.updated_at) : undefined,
    };
  }

  private static mapProspectQueueRow(row: any): CrmProspectQueueItem {
    return {
      id: String(row.id),
      prospectId: String(row.prospect_id),
      loteEnvioId: String(row.lote_envio_id || ''),
      templateId: String(row.template_id || ''),
      campanhaCodigo: String(row.campanha_codigo || ''),
      mensagemRenderizada: String(row.mensagem_renderizada || ''),
      modoEnvio: (row.modo_envio || 'ASSISTIDO') as CrmProspectQueueMode,
      status: (row.status || 'PENDENTE') as CrmProspectQueueStatus,
      agendadoPara: String(row.agendado_para || new Date().toISOString()),
      enviadoEm: row.enviado_em ? String(row.enviado_em) : undefined,
      tentativas: Number(row.tentativas || 0),
      erroUltimo: row.erro_ultimo ? String(row.erro_ultimo) : undefined,
      operadorNome: String(row.operador_nome || 'Equipe'),
      anexoUrl: row.anexo_url ? String(row.anexo_url) : undefined,
      anexoNome: row.anexo_nome ? String(row.anexo_nome) : undefined,
      anexoMime: row.anexo_mime ? String(row.anexo_mime) : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
    };
  }

  static async uploadCrmProspectAttachment(file: File): Promise<CrmProspectAttachment> {
    if (file.size > MAX_PROSPECT_ATTACHMENT_BYTES) {
      throw new Error('O arquivo excede o limite de 15 MB.');
    }
    const allowedMimes = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
      'video/mp4',
    ]);
    const lowerName = file.name.toLowerCase();
    const inferredMime =
      file.type ||
      (lowerName.endsWith('.pdf')
        ? 'application/pdf'
        : lowerName.endsWith('.png')
        ? 'image/png'
        : lowerName.endsWith('.webp')
        ? 'image/webp'
        : lowerName.endsWith('.mp4')
        ? 'video/mp4'
        : lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')
        ? 'image/jpeg'
        : '');

    if (!allowedMimes.has(inferredMime)) {
      throw new Error('Formato não suportado. Envie PDF, PNG, JPG, WebP ou MP4.');
    }

    if (!this.isConfigured()) {
      return {
        url: URL.createObjectURL(file),
        nome: file.name,
        mime: inferredMime,
        incluirLinkNaMensagem: true,
      };
    }

    const safeName = file.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '_');
    const path = `${Date.now()}-${safeName}`;

    const { error: uploadError } = await supabase!.storage
      .from('crm-prospeccao-anexos')
      .upload(path, file, {
        contentType: inferredMime,
        upsert: false,
      });

    if (uploadError) throw uploadError;

    const { data } = supabase!.storage
      .from('crm-prospeccao-anexos')
      .getPublicUrl(path);

    return {
      url: data.publicUrl,
      nome: file.name,
      mime: inferredMime,
      incluirLinkNaMensagem: true,
    };
  }

  static async getCrmProspects(): Promise<CrmProspect[]> {
    if (!this.isConfigured()) return [];
    const pageSize = 1000;
    const allRows: any[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase!
        .from('crm_prospects')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        console.warn('Falha ao buscar crm_prospects:', error);
        break;
      }
      const rows = data || [];
      allRows.push(...rows);
      if (rows.length < pageSize) break;
      from += pageSize;
    }

    return allRows.map(row => this.mapProspectRow(row));
  }

  static async bulkInsertCrmProspects(
    rows: Array<Omit<CrmProspect, 'id' | 'createdAt' | 'updatedAt'>>,
    options?: { overwriteDuplicates?: boolean }
  ): Promise<CrmProspect[]> {
    if (!this.isConfigured() || rows.length === 0) return [];
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const dedupedByPhone = new Map<string, Omit<CrmProspect, 'id' | 'createdAt' | 'updatedAt'>>();
    for (const r of rows) {
      const key = r.telefoneNormalizado.trim();
      if (!key) continue;
      dedupedByPhone.set(key, r);
    }
    const dedupedRows = Array.from(dedupedByPhone.values());
    if (dedupedRows.length === 0) return await this.getCrmProspects();

    const chunkSize = 100;
    for (let i = 0; i < dedupedRows.length; i += chunkSize) {
      const chunk = dedupedRows.slice(i, i + chunkSize).map(r => ({
        nome: r.nome.trim(),
        telefone: r.telefone.trim(),
        telefone_normalizado: r.telefoneNormalizado.trim(),
        lote_origem: r.loteOrigem.trim() || 'Manual',
        status: r.status || 'NAO_CONTATADO',
        template_id: r.templateId || null,
        ultimo_contato_em: r.ultimoContatoEm || null,
        lead_convertido_id: isUuid(r.leadConvertidoId) ? r.leadConvertidoId : null,
        cliente_existente_id: isUuid(r.clienteExistenteId) ? r.clienteExistenteId : null,
        observacoes: r.observacoes || null,
        criado_por: r.criadoPor || null,
      }));
      const { error } = await supabase!
        .from('crm_prospects')
        .upsert(chunk, {
          onConflict: 'telefone_normalizado',
          ignoreDuplicates: !options?.overwriteDuplicates,
        });
      if (error) throw error;
    }

    return await this.getCrmProspects();
  }

  static async saveCrmProspect(prospect: CrmProspect): Promise<CrmProspect> {
    if (!this.isConfigured()) return prospect;
    const isUuid = (v?: string) =>
      Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));

    const payload: Record<string, any> = {
      ...(isUuid(prospect.id) ? { id: prospect.id } : {}),
      nome: prospect.nome.trim(),
      telefone: prospect.telefone.trim(),
      telefone_normalizado: prospect.telefoneNormalizado.trim(),
      lote_origem: prospect.loteOrigem.trim() || 'Manual',
      status: prospect.status || 'NAO_CONTATADO',
      template_id: prospect.templateId || null,
      ultimo_contato_em: prospect.ultimoContatoEm || null,
      lead_convertido_id: isUuid(prospect.leadConvertidoId) ? prospect.leadConvertidoId : null,
      cliente_existente_id: isUuid(prospect.clienteExistenteId) ? prospect.clienteExistenteId : null,
      observacoes: prospect.observacoes || null,
      criado_por: prospect.criadoPor || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase!
      .from('crm_prospects')
      .upsert(payload)
      .select()
      .single();

    if (error) throw error;
    return this.mapProspectRow(data);
  }

  static async bulkUpdateCrmProspectPhones(
    updates: Array<{ id: string; telefone: string; telefoneNormalizado: string }>
  ): Promise<void> {
    if (!this.isConfigured() || updates.length === 0) return;
    const validUpdates = updates.filter(u => u.id && !u.id.startsWith('prosp-'));
    if (validUpdates.length === 0) return;
    const nowIso = new Date().toISOString();
    const chunkSize = 10;
    for (let i = 0; i < validUpdates.length; i += chunkSize) {
      const chunk = validUpdates.slice(i, i + chunkSize);
      const results = await Promise.all(
        chunk.map(u =>
          supabase!
            .from('crm_prospects')
            .update({
              telefone: u.telefone.trim(),
              telefone_normalizado: u.telefoneNormalizado.trim(),
              updated_at: nowIso,
            })
            .eq('id', u.id)
        )
      );
      const failed = results.find(r => r.error);
      if (failed?.error) throw failed.error;
    }
  }

  static async deleteCrmProspect(prospectId: string): Promise<void> {
    if (!this.isConfigured() || prospectId.startsWith('prosp-')) return;
    const { error } = await supabase!.from('crm_prospects').delete().eq('id', prospectId);
    if (error) throw error;
  }

  static async bulkDeleteCrmProspects(prospectIds: string[]): Promise<void> {
    if (!this.isConfigured()) return;
    const validIds = prospectIds.filter(id => id && !id.startsWith('prosp-'));
    if (validIds.length === 0) return;

    const chunkSize = 100;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const { error } = await supabase!.from('crm_prospects').delete().in('id', chunk);
      if (error) throw error;
    }
  }

  static async getCrmProspectQueue(): Promise<CrmProspectQueueItem[]> {
    if (!this.isConfigured()) return [];
    const pageSize = 1000;
    const allRows: any[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase!
        .from('crm_prospeccao_fila')
        .select('*')
        .neq('status', 'CANCELADO')
        .order('agendado_para', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + pageSize - 1);

      if (error) {
        console.warn('Falha ao buscar crm_prospeccao_fila:', error);
        break;
      }
      const rows = data || [];
      allRows.push(...rows);
      if (rows.length < pageSize) break;
      from += pageSize;
    }

    return allRows.map(row => this.mapProspectQueueRow(row));
  }

  static async enqueueCrmProspectBatch(
    items: Array<Omit<CrmProspectQueueItem, 'id' | 'createdAt'>>
  ): Promise<CrmProspectQueueItem[]> {
    if (!this.isConfigured() || items.length === 0) return [];
    const chunkSize = 100;
    const inserted: CrmProspectQueueItem[] = [];

    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize).map(item => ({
        prospect_id: item.prospectId,
        lote_envio_id: item.loteEnvioId,
        template_id: item.templateId,
        campanha_codigo: item.campanhaCodigo,
        mensagem_renderizada: item.mensagemRenderizada,
        modo_envio: item.modoEnvio || 'ASSISTIDO',
        status: item.status || 'PENDENTE',
        agendado_para: item.agendadoPara,
        enviado_em: item.enviadoEm || null,
        tentativas: item.tentativas || 0,
        erro_ultimo: item.erroUltimo || null,
        operador_nome: item.operadorNome || 'Equipe',
        anexo_url: item.anexoUrl || null,
        anexo_nome: item.anexoNome || null,
        anexo_mime: item.anexoMime || null,
      }));
      const { data, error } = await supabase!
        .from('crm_prospeccao_fila')
        .insert(chunk)
        .select();
      if (error) throw error;
      for (const row of data || []) {
        inserted.push(this.mapProspectQueueRow(row));
      }
    }

    return inserted;
  }

  static async updateCrmProspectQueueItem(item: CrmProspectQueueItem): Promise<CrmProspectQueueItem> {
    if (!this.isConfigured() || item.id.startsWith('pfila-')) return item;
    const { data, error } = await supabase!
      .from('crm_prospeccao_fila')
      .update({
        agendado_para: item.agendadoPara,
        template_id: item.templateId,
        campanha_codigo: item.campanhaCodigo,
        mensagem_renderizada: item.mensagemRenderizada,
        modo_envio: item.modoEnvio || 'ASSISTIDO',
        status: item.status,
        enviado_em: item.enviadoEm || null,
        tentativas: item.tentativas,
        erro_ultimo: item.erroUltimo || null,
        anexo_url: item.anexoUrl || null,
        anexo_nome: item.anexoNome || null,
        anexo_mime: item.anexoMime || null,
      })
      .eq('id', item.id)
      .select()
      .single();

    if (error) throw error;
    return this.mapProspectQueueRow(data);
  }

  static async bulkUpdateCrmProspectQueueStatus(
    ids: string[],
    status: CrmProspectQueueStatus
  ): Promise<void> {
    if (!this.isConfigured()) return;
    const validIds = ids.filter(id => !id.startsWith('pfila-'));
    if (validIds.length === 0) return;

    const chunkSize = 100;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const { error } = await supabase!
        .from('crm_prospeccao_fila')
        .update({ status })
        .in('id', chunk);
      if (error) throw error;
    }
  }

  static async deleteCrmProspectQueueItems(ids: string[]): Promise<void> {
    if (!this.isConfigured()) return;
    const validIds = ids.filter(id => id && !id.startsWith('pfila-'));
    if (validIds.length === 0) return;

    const chunkSize = 100;
    for (let i = 0; i < validIds.length; i += chunkSize) {
      const chunk = validIds.slice(i, i + chunkSize);
      const { error } = await supabase!
        .from('crm_prospeccao_fila')
        .delete()
        .in('id', chunk);
      if (error) throw error;
    }
  }

  static async returnLeadToProspecting(
    leadId: string,
    adminEmail: string,
    adminPin: string
  ): Promise<string> {
    if (!this.isConfigured()) return leadId;
    const { data, error } = await supabase!.rpc('devolver_lead_para_prospeccao', {
      p_lead_id: leadId,
      p_admin_email: adminEmail.trim().toLowerCase(),
      p_admin_pin: adminPin.trim(),
    });
    if (error) {
      throw new Error(error.message || 'Falha ao devolver oportunidade para Prospecção.');
    }
    return String(data || '');
  }

  static async getRawTableForBackup(tableName: string): Promise<Array<Record<string, unknown>>> {
    if (!this.isConfigured()) return [];
    const pageSize = 1000;
    const allRows: Array<Record<string, unknown>> = [];
    let from = 0;

    try {
      while (true) {
        const { data, error } = await supabase!
          .from(tableName)
          .select('*')
          .range(from, from + pageSize - 1);

        if (error) {
          console.warn(`Aviso ao ler tabela ${tableName} para backup:`, error);
          break;
        }
        const batch = (data || []) as Array<Record<string, unknown>>;
        allRows.push(...batch);
        if (batch.length < pageSize) break;
        from += pageSize;
      }
    } catch (err) {
      console.warn(`Erro ao ler tabela ${tableName} para backup:`, err);
    }

    return allRows;
  }

  // ==========================================
  // WHATSAPP CLOUD API & COEXISTENCE (CRM FASE B)
  // ==========================================

  private static mapWhatsAppConversationRow(c: any): WhatsAppConversation {
    return {
      id: String(c.id),
      clienteTelefone: String(c.cliente_telefone || ''),
      telefoneNormalizado: String(c.telefone_normalizado || ''),
      clienteId: c.cliente_id || undefined,
      unidadeId: c.unidade_id || undefined,
      whatsappPhoneNumberId: c.whatsapp_phone_number_id || undefined,
      contatoNome: c.contato_nome || undefined,
      modo: String(c.modo || 'HUMANO'),
      janela24hExpiraEm: c.janela_24h_expira_em || undefined,
      ultimaMensagemEm: c.ultima_mensagem_em || undefined,
      naoLidasCount: Number(c.nao_lidas_count || 0),
      ultimaLeituraOperadorEm: c.ultima_leitura_operador_em || undefined,
      atribuidoParaEmail: c.atribuido_para_email || undefined,
      atribuidoParaNome: c.atribuido_para_nome || undefined,
      atribuidoEm: c.atribuido_em || undefined,
      tags: Array.isArray(c.tags) ? c.tags.map((t: unknown) => String(t).trim()).filter(Boolean) : [],
      createdAt: c.created_at || undefined,
    };
  }

  static async getWhatsAppConversations(): Promise<WhatsAppConversation[]> {
    if (!this.isConfigured()) return [];
    const { data, error } = await supabase!
      .from('whatsapp_conversas')
      .select('*')
      .order('ultima_mensagem_em', { ascending: false, nullsFirst: false })
      .limit(200);
    if (error) {
      console.warn('Falha ao buscar whatsapp_conversas:', error);
      return [];
    }
    return (data || []).map(row => this.mapWhatsAppConversationRow(row));
  }

  static async getWhatsAppMessages(conversaId: string, limit = 150): Promise<WhatsAppMessage[]> {
    if (!this.isConfigured() || !conversaId) return [];
    const { data, error } = await supabase!
      .from('whatsapp_mensagens')
      .select('*')
      .eq('conversa_id', conversaId)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) {
      console.warn('Falha ao buscar whatsapp_mensagens:', error);
      return [];
    }
    return (data || []).map((m: any) => ({
      id: String(m.id),
      conversaId: String(m.conversa_id),
      whatsappMessageId: m.whatsapp_message_id || undefined,
      direcao: (m.direcao || 'INBOUND') as WhatsAppMessageDirection,
      remetente: String(m.remetente || 'CLIENTE'),
      tipo: String(m.tipo || 'text'),
      conteudo: m.conteudo ?? undefined,
      midiaUrl: m.midia_url || undefined,
      midiaMime: m.midia_mime || undefined,
      midiaNome: m.midia_nome || undefined,
      statusEntrega: (m.status_entrega || undefined) as WhatsAppMessageDeliveryStatus | undefined,
      erroDetalhe: m.erro_detalhe || undefined,
      templateName: m.template_name || undefined,
      templateCategoria: (m.template_categoria || undefined) as MetaTemplateCategory | undefined,
      campanhaCodigo: m.campanha_codigo || undefined,
      operadorNome: m.operador_nome || undefined,
      operadorEmail: m.operador_email || undefined,
      metadata: m.metadata && typeof m.metadata === 'object' ? m.metadata : {},
      createdAt: String(m.created_at || new Date().toISOString()),
    }));
  }

  static async getMonthlyMarketingUsage(): Promise<number> {
    if (!this.isConfigured()) return 0;
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
    const { count, error } = await supabase!
      .from('whatsapp_mensagens')
      .select('id', { count: 'exact', head: true })
      .eq('direcao', 'OUTBOUND')
      .eq('template_categoria', 'MARKETING')
      .gte('created_at', monthStart.toISOString());
    if (error) {
      console.warn('Falha ao contar uso mensal MARKETING:', error);
      return 0;
    }
    return Number(count || 0);
  }

  static async getWhatsAppChannelMetrics(): Promise<WhatsAppChannelMetrics> {
    if (!this.isConfigured()) {
      return {
        activeWindow24hCount: 0,
        deliveredCount: 0,
        readCount: 0,
        sentOutboundCount: 0,
        coexistenceEchoCount: 0,
        monthlyMarketingUsed: 0,
        optOutCount: 0,
      };
    }

    const nowIso = new Date().toISOString();
    const ninetyDaysAgoIso = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

    const [winRes, msgRes, monthlyMarketingUsed, optOutRes] = await Promise.all([
      supabase!
        .from('whatsapp_conversas')
        .select('id', { count: 'exact', head: true })
        .gt('janela_24h_expira_em', nowIso),
      supabase!
        .from('whatsapp_mensagens')
        .select('status_entrega, metadata')
        .eq('direcao', 'OUTBOUND')
        .gte('created_at', ninetyDaysAgoIso)
        .limit(2000),
      this.getMonthlyMarketingUsage(),
      supabase!
        .from('clientes')
        .select('id', { count: 'exact', head: true })
        .eq('aceita_campanhas_whatsapp', false)
        .not('optout_marketing_em', 'is', null),
    ]);

    const outboundRows = Array.isArray(msgRes.data) ? msgRes.data : [];
    let deliveredCount = 0;
    let readCount = 0;
    let coexistenceEchoCount = 0;
    for (const row of outboundRows as any[]) {
      if (row.status_entrega === 'delivered' || row.status_entrega === 'read') {
        deliveredCount += 1;
      }
      if (row.status_entrega === 'read') {
        readCount += 1;
      }
      if (row.metadata && typeof row.metadata === 'object' && row.metadata.via_coexistence === true) {
        coexistenceEchoCount += 1;
      }
    }

    return {
      activeWindow24hCount: Number(winRes.count || 0),
      deliveredCount,
      readCount,
      sentOutboundCount: outboundRows.length,
      coexistenceEchoCount,
      monthlyMarketingUsed,
      optOutCount: Number(optOutRes.count || 0),
    };
  }

  static async claimWhatsAppConversation(
    conversaId: string,
    operator: { email: string; nome: string }
  ): Promise<WhatsAppConversation | null> {
    if (!this.isConfigured() || !conversaId) return null;
    const { data, error } = await supabase!
      .from('whatsapp_conversas')
      .update({
        atribuido_para_email: operator.email,
        atribuido_para_nome: operator.nome,
        atribuido_em: new Date().toISOString(),
      })
      .eq('id', conversaId)
      .select('*')
      .single();
    if (error) throw error;
    return data ? this.mapWhatsAppConversationRow(data) : null;
  }

  static async releaseWhatsAppConversation(
    conversaId: string
  ): Promise<WhatsAppConversation | null> {
    if (!this.isConfigured() || !conversaId) return null;
    const { data, error } = await supabase!
      .from('whatsapp_conversas')
      .update({
        atribuido_para_email: null,
        atribuido_para_nome: null,
        atribuido_em: null,
      })
      .eq('id', conversaId)
      .select('*')
      .single();
    if (error) throw error;
    return data ? this.mapWhatsAppConversationRow(data) : null;
  }

  static async updateWhatsAppConversationUnit(
    conversaId: string,
    unidadeId: string | null
  ): Promise<WhatsAppConversation | null> {
    if (!this.isConfigured() || !conversaId) return null;
    const { data, error } = await supabase!
      .from('whatsapp_conversas')
      .update({ unidade_id: unidadeId })
      .eq('id', conversaId)
      .select('*')
      .single();
    if (error) throw error;
    return data ? this.mapWhatsAppConversationRow(data) : null;
  }

  static async updateWhatsAppConversationTags(
    conversaId: string,
    tags: string[]
  ): Promise<WhatsAppConversation | null> {
    if (!this.isConfigured() || !conversaId) return null;
    const seen = new Set<string>();
    const normalized: string[] = [];
    for (const raw of tags) {
      const cleaned = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      normalized.push(cleaned);
    }
    const { data, error } = await supabase!
      .from('whatsapp_conversas')
      .update({ tags: normalized })
      .eq('id', conversaId)
      .select('*')
      .single();
    if (error) throw error;
    return data ? this.mapWhatsAppConversationRow(data) : null;
  }

  static async markWhatsAppConversationRead(conversaId: string): Promise<void> {
    if (!this.isConfigured() || !conversaId) return;
    const { error } = await supabase!
      .from('whatsapp_conversas')
      .update({
        nao_lidas_count: 0,
        ultima_leitura_operador_em: new Date().toISOString(),
      })
      .eq('id', conversaId);
    if (error) {
      console.warn('Falha ao marcar conversa como lida:', error);
    }
  }

  static async markWhatsAppMessageReadOnMeta(params: {
    conversaId?: string;
    messageId: string;
    unidadeId?: string;
  }): Promise<void> {
    if (!this.isConfigured() || !params.messageId) return;
    try {
      await this.invokeWhatsAppSend({
        action: 'mark_read',
        conversaId: params.conversaId,
        messageId: params.messageId,
        unidadeId: params.unidadeId,
      });
    } catch {
      // Best-effort read receipt on Meta Graph API
    }
  }

  static async uploadWhatsAppMedia(
    conversaId: string,
    file: File
  ): Promise<{
    storagePath: string;
    mimeType: string;
    fileName: string;
    mediaType: 'image' | 'document';
  }> {
    if (!this.isConfigured()) {
      throw new Error('Supabase não configurado.');
    }
    const maxBytes = 16 * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new Error('Arquivo excede o limite de 16 MB.');
    }
    const allowedMimes = new Set([
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/pdf',
    ]);
    const mimeType = (file.type || '').split(';')[0].trim().toLowerCase();
    if (!allowedMimes.has(mimeType)) {
      throw new Error('Formato não suportado. Envie JPG, PNG, WebP ou PDF.');
    }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'arquivo';
    const storagePath = `${conversaId}/out-${Date.now()}-${safeName}`;
    const { error } = await supabase!.storage
      .from('whatsapp-midias')
      .upload(storagePath, file, { contentType: mimeType, upsert: false });
    if (error) {
      throw new Error(error.message || 'Falha ao enviar mídia para o Storage.');
    }
    return {
      storagePath,
      mimeType,
      fileName: file.name,
      mediaType: mimeType === 'application/pdf' ? 'document' : 'image',
    };
  }

  static async getWhatsAppMediaSignedUrl(
    storagePath: string,
    expiresInSeconds = 3600
  ): Promise<string | null> {
    if (!storagePath) return null;
    if (/^https?:\/\//i.test(storagePath)) return storagePath;
    if (!this.isConfigured()) return null;
    const { data, error } = await supabase!.storage
      .from('whatsapp-midias')
      .createSignedUrl(storagePath, expiresInSeconds);
    if (error || !data?.signedUrl) {
      console.warn('Falha ao gerar signed URL de whatsapp-midias:', error);
      return null;
    }
    return data.signedUrl;
  }

  static async invokeWhatsAppSend(payload: Record<string, unknown>): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    conversaId?: string;
    wamid?: string | null;
    used?: number;
    limit?: number;
    results?: MetaHealthcheckUnitResult[];
    wabaSubscription?: { ok: boolean; wabaId?: string | null; error?: string | null } | null;
    templates?: MetaSyncedTemplate[];
    marketingUsed?: number;
  }> {
    if (!this.isConfigured()) {
      return { ok: false, message: 'Supabase não configurado.' };
    }
    const { data, error } = await supabase!.functions.invoke('whatsapp-send', {
      body: payload,
    });
    if (error) {
      try {
        const ctx = (error as any).context;
        if (ctx && typeof ctx.json === 'function') {
          const errJson = await ctx.json();
          if (errJson && typeof errJson === 'object') {
            return { ok: false, ...errJson };
          }
        }
      } catch {
        // ignore parse fallback
      }
      return {
        ok: false,
        message: (error as any)?.message || 'Falha ao invocar whatsapp-send.',
      };
    }
    return (data || { ok: false, message: 'Resposta vazia de whatsapp-send.' }) as any;
  }

  static async processWhatsAppProspectingQueueNow(options?: {
    ignoreSchedule?: boolean;
  }): Promise<{
    ok: boolean;
    skipped?: boolean;
    reason?: string;
    message?: string;
    processed?: number;
    sent?: number;
    failed?: number;
    canceled?: number;
  }> {
    if (!this.isConfigured()) {
      return { ok: false, message: 'Supabase não configurado.' };
    }
    const { data, error } = await supabase!.functions.invoke('whatsapp-queue-worker', {
      body: {
        manualTrigger: true,
        ignoreSchedule: Boolean(options?.ignoreSchedule),
      },
    });
    if (error) {
      try {
        const ctx = (error as any).context;
        if (ctx && typeof ctx.json === 'function') {
          const errJson = await ctx.json();
          if (errJson && typeof errJson === 'object') {
            return { ok: false, ...errJson };
          }
        }
      } catch {
        // ignore parse fallback
      }
      return {
        ok: false,
        message: (error as any)?.message || 'Falha ao invocar whatsapp-queue-worker.',
      };
    }
    return (data || { ok: false, message: 'Resposta vazia de whatsapp-queue-worker.' }) as any;
  }

  static async runMetaHealthcheck(): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    results?: MetaHealthcheckUnitResult[];
    wabaSubscription?: { ok: boolean; wabaId?: string | null; error?: string | null } | null;
  }> {
    return this.invokeWhatsAppSend({ action: 'healthcheck' });
  }

  static async syncMetaTemplates(): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    templates?: MetaSyncedTemplate[];
    marketingUsed?: number;
  }> {
    return this.invokeWhatsAppSend({ action: 'sync_templates' });
  }

  static async upsertMetaTemplate(payload: {
    templateId?: string | null;
    name: string;
    language?: string;
    category: MetaTemplateCategory;
    headerText?: string | null;
    bodyText: string;
    footerText?: string | null;
    exampleParams?: string[];
    allowCategoryEdit?: boolean;
  }): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
    id?: string | null;
    status?: string;
    category?: string;
    name?: string;
    language?: string;
  }> {
    return this.invokeWhatsAppSend({
      action: 'upsert_template',
      ...payload,
    });
  }

  static async deleteMetaTemplate(params: {
    name: string;
    templateId?: string;
  }): Promise<{
    ok: boolean;
    code?: string;
    message?: string;
  }> {
    return this.invokeWhatsAppSend({
      action: 'delete_template',
      ...params,
    });
  }

  static subscribeToWhatsAppRealtime(handlers: {
    onConversationChange?: () => void;
    onMessageChange?: (conversaId?: string) => void;
  }): () => void {
    if (!this.isConfigured()) return () => {};
    const channel = supabase!
      .channel('realtime_whatsapp_crm_channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_conversas' },
        () => {
          handlers.onConversationChange?.();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whatsapp_mensagens' },
        payload => {
          const convId =
            (payload.new as any)?.conversa_id ||
            (payload.old as any)?.conversa_id ||
            undefined;
          handlers.onMessageChange?.(convId ? String(convId) : undefined);
        }
      )
      .subscribe();

    return () => {
      supabase!.removeChannel(channel);
    };
  }
}
