-- ====================================================================
-- JuJu Delivery - Schema Relacional Supabase (PostgreSQL)
-- Confeitaria Artesanal: Central de Produção e Múltiplas Lojas (N-Lojas)
-- ====================================================================

-- Habilitar UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. TABELA DE UNIDADES / FILIAIS (Escalável para Central + N-Lojas)
CREATE TABLE IF NOT EXISTS public.empresas_unidades (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_unidade VARCHAR(30) UNIQUE NOT NULL, -- Ex: 'CENTRAL', 'LOJA-01', 'LOJA-02'
    nome VARCHAR(100) NOT NULL,                -- Ex: 'Central de Produção', 'Loja Jardins'
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('CENTRAL', 'LOJA')),
    endereco TEXT NOT NULL,
    cidade VARCHAR(80) NOT NULL DEFAULT 'São Paulo',
    telefone_whatsapp VARCHAR(25) NOT NULL,
    chave_pix VARCHAR(100),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. TABELA DE CATEGORIAS DE PRODUTOS
CREATE TABLE IF NOT EXISTS public.categorias (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome VARCHAR(60) UNIQUE NOT NULL,
    ordem INT NOT NULL DEFAULT 0,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. TABELA DE PRODUTOS
CREATE TABLE IF NOT EXISTS public.produtos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_sku VARCHAR(30) UNIQUE NOT NULL,
    descricao VARCHAR(150) NOT NULL,
    foto_url TEXT,
    preco_unitario NUMERIC(10,2) NOT NULL CHECK (preco_unitario > 0),
    unidade_medida VARCHAR(10) NOT NULL DEFAULT 'UN' CHECK (unidade_medida IN ('UN', 'KG', 'G', 'CENTO', 'CX')),
    categoria_id UUID NOT NULL REFERENCES public.categorias(id) ON DELETE RESTRICT,
    tempo_producao_minutos INT NOT NULL DEFAULT 30,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. TABELA DE PEDIDOS
CREATE TABLE IF NOT EXISTS public.pedidos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    numero_pedido VARCHAR(30) UNIQUE NOT NULL, -- Ex: '#PED-2026-0042'
    status VARCHAR(20) NOT NULL DEFAULT 'PENDENTE' 
        CHECK (status IN ('PENDENTE', 'CONFIRMADO', 'EM_PRODUCAO', 'PRONTO', 'EM_ROTA', 'ENTREGUE', 'CANCELADO')),
    data_pedido TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    data_hora_entrega TIMESTAMPTZ NOT NULL,
    data_hora_entrega_fim TIMESTAMPTZ,
    turno_entrega VARCHAR(10) CHECK (turno_entrega IN ('MANHA', 'TARDE', 'NOITE')),
    tipo_entrega VARCHAR(15) NOT NULL CHECK (tipo_entrega IN ('DELIVERY', 'RETIRADA')),
    unidade_origem_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    unidade_retirada_id UUID REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    cliente_nome VARCHAR(100) NOT NULL,
    cliente_telefone VARCHAR(25) NOT NULL,
    cliente_endereco TEXT,
    endereco_entrega TEXT,
    valor_subtotal NUMERIC(10,2) NOT NULL DEFAULT 0.00,
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (taxa_entrega >= 0),
    desconto NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (desconto >= 0),
    valor_total NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (valor_total >= 0),
    forma_pagamento VARCHAR(20) NOT NULL CHECK (forma_pagamento IN ('pix', 'debito', 'credito', 'dinheiro')),
    bonificado BOOLEAN NOT NULL DEFAULT FALSE,
    bonificado_motivo TEXT CHECK (bonificado_motivo IS NULL OR bonificado_motivo IN ('INFLUENCIADOR', 'CORTESIA_VIP', 'DEGUSTACAO', 'REPOSICAO_AVARIA', 'EVENTO', 'USO_INTERNO')),
    troco_para NUMERIC(10,2),
    instrucoes_pagamento TEXT,
    observacoes TEXT,
    detalhe_entrega TEXT,
    codigo_rastreio TEXT DEFAULT substring(replace(gen_random_uuid()::text, '-', ''), 1, 24),
    campanha_codigo TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. ITENS DO PEDIDO
CREATE TABLE IF NOT EXISTS public.itens_pedido (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pedido_id UUID NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    quantidade NUMERIC(10,3) NOT NULL CHECK (quantidade > 0),
    preco_unitario NUMERIC(10,2) NOT NULL CHECK (preco_unitario >= 0),
    subtotal NUMERIC(10,2) NOT NULL CHECK (subtotal >= 0),
    observacoes_item TEXT
);

-- 6. CONTROLE DE ESTOQUE POR UNIDADE (Central e Filiais)
CREATE TABLE IF NOT EXISTS public.estoque_unidades (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    unidade_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    quantidade_atual NUMERIC(10,3) NOT NULL DEFAULT 0.000,
    quantidade_minima NUMERIC(10,3) NOT NULL DEFAULT 5.000,
    data_atualizacao TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (unidade_id, produto_id)
);

-- 7. MOVIMENTAÇÕES DE ESTOQUE (Entrada, Venda, Transferência, Ajuste)
CREATE TABLE IF NOT EXISTS public.movimentacoes_estoque (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tipo VARCHAR(25) NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA_VENDA', 'TRANSFERENCIA', 'PERDA', 'AJUSTE_INVENTARIO')),
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    unidade_origem_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    unidade_destino_id UUID REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    quantidade NUMERIC(10,3) NOT NULL CHECK (quantidade > 0),
    motivo TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. CONTROLE DE PRODUÇÃO CENTRALIZADA (Baseada em Pedidos)
CREATE TABLE IF NOT EXISTS public.ordens_producao (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    codigo_ordem VARCHAR(30) UNIQUE NOT NULL, -- Ex: 'OP-20261114-M'
    data_producao DATE NOT NULL,
    turno VARCHAR(15) NOT NULL CHECK (turno IN ('MANHA', 'TARDE', 'NOITE')),
    status VARCHAR(20) NOT NULL DEFAULT 'PLANEJADA' CHECK (status IN ('PLANEJADA', 'EM_PREPARO', 'DECORACAO', 'CONCLUIDA', 'CANCELADA')),
    unidade_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    observacoes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.itens_producao (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ordem_producao_id UUID NOT NULL REFERENCES public.ordens_producao(id) ON DELETE CASCADE,
    produto_id UUID NOT NULL REFERENCES public.produtos(id) ON DELETE RESTRICT,
    quantidade_planejada NUMERIC(10,3) NOT NULL CHECK (quantidade_planejada > 0),
    quantidade_produzida NUMERIC(10,3) NOT NULL DEFAULT 0.000,
    unidade_destino_id UUID REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    pedido_origem_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL
);

-- 9. PERFIS DE USUÁRIOS (Controle de Acesso — credenciais hash em private.operador_credenciais)
CREATE TABLE IF NOT EXISTS public.usuarios_perfis (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(120) UNIQUE NOT NULL,
    nome VARCHAR(100) NOT NULL,
    avatar_url TEXT,
    role VARCHAR(20) NOT NULL DEFAULT 'ATENDIMENTO' CHECK (role IN ('ADMIN', 'GERENTE', 'ATENDIMENTO', 'CONFEITEIRO')),
    unidade_padrao_id UUID REFERENCES public.empresas_unidades(id) ON DELETE SET NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    crm_habilitado BOOLEAN NOT NULL DEFAULT TRUE,
    unidades_permitidas JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. CONFIGURAÇÕES GERAIS DA APLICAÇÃO (Metas por Unidade, Cardápio Digital, etc.)
CREATE TABLE IF NOT EXISTS public.app_configuracoes (
    chave TEXT PRIMARY KEY,
    valor JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. MEIOS DE PAGAMENTO DO FINANCEIRO (Conciliação Bancária & Controle de NF)
CREATE TABLE IF NOT EXISTS public.meios_pagamento_financeiro (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome TEXT UNIQUE NOT NULL,
    categoria TEXT NOT NULL DEFAULT 'OUTROS'
        CHECK (categoria IN ('PIX', 'CARTAO', 'DINHEIRO', 'BOLETO', 'BONIFICADO', 'OUTROS')),
    exige_nf_padrao BOOLEAN NOT NULL DEFAULT TRUE,
    unidade_destino_id UUID REFERENCES public.empresas_unidades(id) ON DELETE SET NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    ordem INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_meios_pagamento_financeiro_unidade_destino_id
  ON public.meios_pagamento_financeiro (unidade_destino_id);

-- 12. CONCILIAÇÃO BANCÁRIA E CONTROLE DE NOTA FISCAL POR PEDIDO
CREATE TABLE IF NOT EXISTS public.financeiro_pedidos (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pedido_id UUID NOT NULL UNIQUE REFERENCES public.pedidos(id) ON DELETE CASCADE,
    conciliacao_status TEXT NOT NULL DEFAULT 'PENDENTE'
        CHECK (conciliacao_status IN ('PENDENTE', 'PARCIAL', 'CONCILIADO')),
    meio_pagamento_id UUID REFERENCES public.meios_pagamento_financeiro(id) ON DELETE SET NULL,
    meio_pagamento_nome TEXT,
    data_pagamento DATE,
    data_extrato DATE,
    valor_conciliado NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (valor_conciliado >= 0),
    lancamentos JSONB NOT NULL DEFAULT '[]'::jsonb,
    referencia_extrato TEXT,
    nf_status TEXT NOT NULL DEFAULT 'PENDENTE'
        CHECK (nf_status IN ('PENDENTE', 'EMITIDA', 'DISPENSADA')),
    nf_data_emissao DATE,
    nf_observacoes TEXT,
    observacoes TEXT,
    atualizado_por TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS financeiro_pedidos_meio_pagamento_id_idx
  ON public.financeiro_pedidos (meio_pagamento_id);
CREATE INDEX IF NOT EXISTS financeiro_pedidos_data_extrato_idx
  ON public.financeiro_pedidos (data_extrato);
CREATE INDEX IF NOT EXISTS financeiro_pedidos_conciliacao_pendente_idx
  ON public.financeiro_pedidos (conciliacao_status)
  WHERE conciliacao_status <> 'CONCILIADO';
CREATE INDEX IF NOT EXISTS financeiro_pedidos_nf_pendente_idx
  ON public.financeiro_pedidos (nf_status)
  WHERE nf_status = 'PENDENTE';

-- ====================================================================
-- TRIGGERS DE INTEGRIDADE E TOTALIZAÇÃO AUTOMÁTICA
-- ====================================================================

-- Função para atualizar o valor total do pedido a partir dos itens
CREATE OR REPLACE FUNCTION public.fn_recalcular_total_pedido()
RETURNS TRIGGER AS $$
DECLARE
    v_pedido_id UUID;
    v_subtotal NUMERIC(10,2);
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_pedido_id := OLD.pedido_id;
    ELSE
        v_pedido_id := NEW.pedido_id;
    END IF;

    SELECT COALESCE(SUM(subtotal), 0.00)
    INTO v_subtotal
    FROM public.itens_pedido
    WHERE pedido_id = v_pedido_id;

    UPDATE public.pedidos
    SET valor_subtotal = v_subtotal,
        valor_total = GREATEST(0.00, v_subtotal + taxa_entrega - desconto),
        updated_at = NOW()
    WHERE id = v_pedido_id;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_recalcular_total_pedido ON public.itens_pedido;
CREATE TRIGGER trg_recalcular_total_pedido
AFTER INSERT OR UPDATE OR DELETE ON public.itens_pedido
FOR EACH ROW
EXECUTE FUNCTION public.fn_recalcular_total_pedido();

-- ====================================================================
-- DADOS INICIAIS (SEED DATA)
-- ====================================================================

-- Inserir Filiais Iniciais (Central + 2 Lojas + 1 Adicional demonstrando N-Lojas)
INSERT INTO public.empresas_unidades (codigo_unidade, nome, tipo, endereco, telefone_whatsapp, chave_pix) VALUES
('CENTRAL', 'Ateliê de Produção', 'CENTRAL', 'Rua dos Padeiros, 500 - Galpão 3, Barra Funda', '+5511999990001', 'financeiro@jujudelivery.com.br'),
('LOJA-01', 'Loja 1 - Jardins', 'LOJA', 'Rua Oscar Freire, 1200, Jardins', '+5511999990002', 'jardins@jujudelivery.com.br'),
('LOJA-02', 'Loja 2 - Moema', 'LOJA', 'Av. Moema, 350, Moema', '+5511999990003', 'moema@jujudelivery.com.br'),
('LOJA-03', 'Loja 3 - Pinheiros', 'LOJA', 'Rua dos Pinheiros, 740, Pinheiros', '+5511999990004', 'pinheiros@jujudelivery.com.br')
ON CONFLICT (codigo_unidade) DO NOTHING;

-- Inserir Categorias Padrão
INSERT INTO public.categorias (nome, ordem) VALUES
('Sobremesas Individuais', 1),
('Encomendas', 2),
('Sazonal', 3),
('Salgados', 4),
('Empório', 5)
ON CONFLICT (nome) DO NOTHING;

-- Inserir Meios de Pagamento Financeiros Padrão
INSERT INTO public.meios_pagamento_financeiro (nome, categoria, exige_nf_padrao, ordem) VALUES
('PixC6', 'PIX', TRUE, 1),
('C6pay', 'CARTAO', TRUE, 2),
('Sumup', 'CARTAO', TRUE, 3),
('Dinheiro', 'DINHEIRO', TRUE, 4),
('Bonificado', 'BONIFICADO', FALSE, 5),
('Boleto', 'BOLETO', TRUE, 6)
ON CONFLICT (nome) DO NOTHING;

-- Taxas de entrega por bairro / prefixo de CEP
CREATE TABLE IF NOT EXISTS public.taxas_entrega_bairros (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bairro TEXT NOT NULL,
    bairro_normalizado TEXT,
    cep_prefixo TEXT,
    unidade_atendimento_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE CASCADE,
    taxa_entrega NUMERIC(10,2) NOT NULL DEFAULT 0,
    tempo_estimado_minutos INTEGER NOT NULL DEFAULT 45,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- CRM: Oportunidades (Funil de Vendas) e Interações
CREATE TABLE IF NOT EXISTS public.crm_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id UUID REFERENCES public.clientes(id) ON DELETE SET NULL,
    unidade_id UUID NOT NULL REFERENCES public.empresas_unidades(id) ON DELETE RESTRICT,
    titulo TEXT NOT NULL,
    cliente_nome TEXT NOT NULL,
    cliente_telefone TEXT NOT NULL,
    origem TEXT NOT NULL DEFAULT 'WHATSAPP',
    etapa TEXT NOT NULL DEFAULT 'NOVO_CONTATO',
    valor_estimado NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (valor_estimado >= 0),
    data_evento DATE,
    temperatura TEXT NOT NULL DEFAULT 'MORNO' CHECK (temperatura IN ('QUENTE', 'MORNO', 'FRIO')),
    motivo_perda TEXT,
    pedido_convertido_id UUID REFERENCES public.pedidos(id) ON DELETE SET NULL,
    ultimo_contato_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    responsavel_nome TEXT,
    observacoes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.crm_interacoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cliente_id UUID NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
    lead_id UUID REFERENCES public.crm_leads(id) ON DELETE SET NULL,
    tipo TEXT NOT NULL,
    canal TEXT NOT NULL DEFAULT 'WHATSAPP',
    campanha_codigo TEXT,
    mensagem_resumo TEXT,
    csat_nota SMALLINT CHECK (csat_nota IS NULL OR (csat_nota >= 1 AND csat_nota <= 5)),
    operador_nome TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
