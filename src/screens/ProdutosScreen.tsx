import React, { useState, useRef, useMemo } from 'react';
import { Product, Category, ProductUnit, StoreUnit, DigitalMenu } from '../types';
import { useCompactToolbar } from '../hooks/useCompactToolbar';
import { 
  Plus, 
  Download, 
  Upload, 
  Trash2, 
  Check, 
  X, 
  Image as ImageIcon,
  FolderPlus,
  LayoutGrid,
  Table as TableIcon,
  Printer,
  Layers,
  Power,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Copy,
  Filter,
  RotateCcw
} from 'lucide-react';
import { ExcelService } from '../services/excelService';
import { PrintReportHeader } from '../components/PrintReportHeader';
import { HybridFilterSort } from '../components/HybridFilterSort';
import { ColumnFilterSortHeader } from '../components/ColumnFilterSortHeader';
import { SearchInput } from '../components/SearchInput';
import { ProdutosReportModal } from '../components/ProdutosReportModal';
import { useExpandedGroups } from '../hooks/useExpandedGroups';
import { CurrencyInput, formatCurrencyBR } from '../components/CurrencyInput';
import { canEditProducts, UserRole } from '../utils/permissions';
import {
  getProductMenuSummary,
  setProductAllAvailableMenus,
  slugifyMenuName,
  toggleProductCustomMenu,
  toggleProductUnitMenu,
} from '../utils/cardapioVisibility';

interface ProdutosScreenProps {
  products: Product[];
  categories: Category[];
  units: StoreUnit[];
  digitalMenus: DigitalMenu[];
  userRole?: UserRole;
  onSaveProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onSaveCategory: (category: Category) => void;
  onDeleteCategory: (categoryId: string) => void;
  onSaveDigitalMenu: (menu: DigitalMenu) => void;
  onDeleteDigitalMenu: (menuId: string) => void;
  onBatchImportProducts: (products: Product[]) => void;
}

export const ProdutosScreen: React.FC<ProdutosScreenProps> = ({
  products,
  categories,
  units,
  digitalMenus,
  userRole = 'ADMIN',
  onSaveProduct,
  onDeleteProduct,
  onSaveCategory,
  onDeleteCategory,
  onSaveDigitalMenu,
  onDeleteDigitalMenu,
  onBatchImportProducts
}) => {
  const canEdit = canEditProducts(userRole);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('TODAS');
  const [statusFilter, setStatusFilter] = useState<'TODOS' | 'ATIVOS' | 'INATIVOS'>('TODOS');
  const [menuFilter, setMenuFilter] = useState<string>('TODOS');
  const [sortBy, setSortBy] = useState<
    | 'NOME_ASC'
    | 'NOME_DESC'
    | 'SKU_ASC'
    | 'SKU_DESC'
    | 'CATEGORIA_ASC'
    | 'CATEGORIA_DESC'
    | 'PRECO_ASC'
    | 'PRECO_DESC'
    | 'TEMPO_ASC'
    | 'TEMPO_DESC'
    | 'STATUS_ASC'
    | 'STATUS_DESC'
  >('NOME_ASC');
  const [viewMode, setViewMode] = useState<'GRID' | 'TABLE'>('GRID');
  const [groupBy, setGroupBy] = useState<'CATEGORIA' | 'STATUS' | 'UNIDADE' | 'NENHUM'>('CATEGORIA');
  const { isGroupExpanded, toggleGroup } = useExpandedGroups(groupBy);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isMenuModalOpen, setIsMenuModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newMenuName, setNewMenuName] = useState('');
  const [newMenuDescription, setNewMenuDescription] = useState('');
  const [copiedMenuId, setCopiedMenuId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const productImageFileRef = useRef<HTMLInputElement>(null);

  const handleProductImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () => {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          setEditingProduct(prev => ({ ...prev, fotoUrl: canvas.toDataURL('image/jpeg', 0.85) }));
        } else {
          setEditingProduct(prev => ({ ...prev, fotoUrl: dataUrl }));
        }
      };
      img.onerror = () => {
        setEditingProduct(prev => ({ ...prev, fotoUrl: dataUrl }));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const activeCategories = useMemo(
    () => categories.filter(c => c.ativo),
    [categories]
  );

  const activeUnits = useMemo(() => units.filter(u => u.ativo), [units]);
  const activeDigitalMenus = useMemo(() => digitalMenus.filter(m => m.ativo), [digitalMenus]);

  const defaultCategoryId = activeCategories[0]?.id || categories[0]?.id || '';

  const [editingProduct, setEditingProduct] = useState<Partial<Product>>({
    sku: `SKU-${Math.floor(100 + Math.random() * 900)}`,
    descricao: '',
    fotoUrl: '/logo.jpg',
    precoUnitario: 0,
    unidade: 'UN',
    categoriaId: defaultCategoryId,
    tempoProducaoMinutos: 30,
    ativo: true,
    cardapioUnidades: [],
    cardapioIds: []
  });

  const filteredProducts = products
    .filter(p => {
      const matchesCategory = selectedCategory === 'TODAS' || p.categoriaId === selectedCategory;
      const matchesStatus =
        statusFilter === 'TODOS'
          ? true
          : statusFilter === 'ATIVOS'
          ? p.ativo
          : !p.ativo;
      const menuSummary = getProductMenuSummary(p, units, digitalMenus);
      const matchesMenu =
        menuFilter === 'TODOS'
          ? true
          : menuFilter === 'VISIVEL_ALGUM'
          ? menuSummary.totalCount > 0
          : menuFilter === 'OCULTO'
          ? menuSummary.totalCount === 0
          : menuFilter.startsWith('UNIT::')
          ? Array.isArray(p.cardapioUnidades) && p.cardapioUnidades.includes(menuFilter.slice(6))
          : menuFilter.startsWith('MENU::')
          ? Array.isArray(p.cardapioIds) && p.cardapioIds.includes(menuFilter.slice(6))
          : true;
      const matchesSearch = 
        p.descricao.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesCategory && matchesStatus && matchesMenu && matchesSearch;
    })
    .sort((a, b) => {
      if (sortBy === 'NOME_DESC') return b.descricao.localeCompare(a.descricao, 'pt-BR');
      if (sortBy === 'SKU_ASC') return a.sku.localeCompare(b.sku, 'pt-BR');
      if (sortBy === 'SKU_DESC') return b.sku.localeCompare(a.sku, 'pt-BR');
      if (sortBy === 'CATEGORIA_ASC' || sortBy === 'CATEGORIA_DESC') {
        const ca = categories.find(c => c.id === a.categoriaId)?.nome || '';
        const cb = categories.find(c => c.id === b.categoriaId)?.nome || '';
        return sortBy === 'CATEGORIA_ASC' ? ca.localeCompare(cb, 'pt-BR') : cb.localeCompare(ca, 'pt-BR');
      }
      if (sortBy === 'PRECO_ASC') return a.precoUnitario - b.precoUnitario;
      if (sortBy === 'PRECO_DESC') return b.precoUnitario - a.precoUnitario;
      if (sortBy === 'TEMPO_ASC') return a.tempoProducaoMinutos - b.tempoProducaoMinutos;
      if (sortBy === 'TEMPO_DESC') return b.tempoProducaoMinutos - a.tempoProducaoMinutos;
      if (sortBy === 'STATUS_ASC') return (a.ativo === b.ativo ? 0 : a.ativo ? -1 : 1);
      if (sortBy === 'STATUS_DESC') return (a.ativo === b.ativo ? 0 : a.ativo ? 1 : -1);
      return a.descricao.localeCompare(b.descricao, 'pt-BR');
    });

  const groupedProducts = useMemo(() => {
    if (groupBy === 'NENHUM') {
      return [{ label: 'Todos os Produtos', items: filteredProducts }];
    }
    const map = new Map<string, Product[]>();
    for (const p of filteredProducts) {
      let key = '';
      if (groupBy === 'CATEGORIA') {
        const cat = categories.find(c => c.id === p.categoriaId);
        key = cat?.nome || 'Sem Categoria';
      } else if (groupBy === 'STATUS') {
        key = p.ativo ? 'Ativos' : 'Inativos';
      } else {
        key = `Unidade: ${p.unidade}`;
      }
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    }
    return Array.from(map.entries())
      .map(([label, items]) => ({ label, items }))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [filteredProducts, groupBy, categories]);

  const hideCategoria = groupBy === 'CATEGORIA';
  const hideStatus = groupBy === 'STATUS';
  const hideUnidade = groupBy === 'UNIDADE';
  const visibleColumnCount = 8 - (hideCategoria ? 1 : 0) - (hideStatus ? 1 : 0);

  const hasActiveFilters =
    selectedCategory !== 'TODAS' ||
    statusFilter !== 'TODOS' ||
    menuFilter !== 'TODOS' ||
    searchTerm.trim() !== '';

  const handleResetFilters = () => {
    setSelectedCategory('TODAS');
    setStatusFilter('TODOS');
    setMenuFilter('TODOS');
    setSearchTerm('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const imported = await ExcelService.importProducts(file, categories);
      if (imported.length > 0) {
        onBatchImportProducts(imported);
        alert(`${imported.length} produtos importados com sucesso a partir da planilha Excel!`);
      }
    } catch (err) {
      console.error(err);
      alert('Erro ao processar arquivo .xlsx. Verifique a estrutura da planilha.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveProduct = () => {
    if (!editingProduct.descricao || !editingProduct.precoUnitario) {
      alert('Informe a descrição e o preço unitário do produto.');
      return;
    }

    const validSelectedCategory = editingProduct.categoriaId &&
      categories.some(c => c.id === editingProduct.categoriaId)
      ? editingProduct.categoriaId
      : defaultCategoryId;

    if (!validSelectedCategory) {
      alert('Cadastre ou ative ao menos uma categoria antes de salvar o produto.');
      return;
    }

    const fullProduct: Product = {
      id: editingProduct.id || `p-${Date.now()}`,
      sku: editingProduct.sku || `SKU-${Date.now()}`,
      descricao: editingProduct.descricao,
      fotoUrl: editingProduct.fotoUrl || '/logo.jpg',
      precoUnitario: Number(editingProduct.precoUnitario),
      unidade: (editingProduct.unidade as ProductUnit) || 'UN',
      categoriaId: validSelectedCategory,
      tempoProducaoMinutos: Number(editingProduct.tempoProducaoMinutos || 30),
      ativo: editingProduct.ativo !== undefined ? editingProduct.ativo : true,
      cardapioUnidades: Array.isArray(editingProduct.cardapioUnidades) ? editingProduct.cardapioUnidades : [],
      cardapioIds: Array.isArray(editingProduct.cardapioIds) ? editingProduct.cardapioIds : []
    };

    onSaveProduct(fullProduct);
    setIsProductModalOpen(false);
  };

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return;
    const cat: Category = {
      id: `cat-${Date.now()}`,
      nome: newCategoryName.trim(),
      ordem: categories.length + 1,
      ativo: true
    };
    onSaveCategory(cat);
    setNewCategoryName('');
  };

  const handleAddDigitalMenu = () => {
    const cleanName = newMenuName.trim();
    if (!cleanName) return;
    const baseSlug = slugifyMenuName(cleanName);
    const existingSlugs = new Set(digitalMenus.map(m => m.slug.toLowerCase()));
    let slug = baseSlug;
    let suffix = 2;
    while (existingSlugs.has(slug.toLowerCase())) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    const newMenu: DigitalMenu = {
      id: `menu-${Date.now()}`,
      slug,
      nome: cleanName,
      descricao: newMenuDescription.trim() || undefined,
      ativo: true,
      ordem: digitalMenus.length + 1,
    };
    onSaveDigitalMenu(newMenu);
    setNewMenuName('');
    setNewMenuDescription('');
  };

  const { ref: topToolbarRef, isCompact: isTopToolbarCompact } =
    useCompactToolbar<HTMLDivElement>({
      deps: [viewMode, canEdit, selectedCategory, statusFilter, menuFilter],
    });

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full bg-[#f8f9ff] overflow-hidden">
      {/* Top Action Bar */}
      <div
        ref={topToolbarRef}
        data-toolbar-compact={isTopToolbarCompact ? 'true' : 'false'}
        className="flex flex-col md:flex-row md:items-center justify-between md:bg-white md:border-b md:border-[#e2e8f0] md:px-6 md:py-4 md:gap-4 print:hidden"
      >
        <div className="bg-white border-b border-[#e2e8f0] px-3 py-2.5 md:p-0 md:bg-transparent md:border-b-0 min-w-0">
          <h1 className="text-xl font-bold text-[#0f172a] font-sans flex flex-wrap items-center gap-2 min-w-0">
            <span>Produtos</span>
            {(() => {
              const catLabel =
                selectedCategory === 'TODAS'
                  ? 'Todas as Categorias'
                  : categories.find(c => c.id === selectedCategory)?.nome || 'Categoria';
              const parts = [catLabel];
              if (statusFilter !== 'TODOS') {
                parts.push(statusFilter === 'ATIVOS' ? 'Ativos' : 'Inativos');
              }
              if (menuFilter !== 'TODOS') {
                if (menuFilter === 'VISIVEL_ALGUM') parts.push('Com Cardápio');
                else if (menuFilter === 'OCULTO') parts.push('Ocultos');
                else if (menuFilter.startsWith('UNIT::')) {
                  parts.push(units.find(u => u.id === menuFilter.slice(6))?.nome || 'Unidade');
                } else if (menuFilter.startsWith('MENU::')) {
                  parts.push(digitalMenus.find(m => m.id === menuFilter.slice(6))?.nome || 'Cardápio');
                }
              }
              if (searchTerm.trim()) {
                parts.push(`Busca: "${searchTerm.trim()}"`);
              }
              const badgeText = `${filteredProducts.length} itens • ${parts.join(' • ')}`;
              return (
                <span
                  className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 max-w-full truncate"
                  title={badgeText}
                >
                  {badgeText}
                </span>
              );
            })()}
          </h1>
        </div>

        <div data-toolbar-group className="bg-white border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2">
          <div className="inline-flex h-8 items-center rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs shrink-0" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              onClick={() => setViewMode('GRID')}
              title="Visualização em Cards"
              aria-label="Visualização em Cards"
              className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'GRID' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('TABLE')}
              title="Visualização em Tabela"
              aria-label="Visualização em Tabela"
              className={`h-full flex items-center justify-center px-2 rounded-md text-xs font-semibold transition-colors ${
                viewMode === 'TABLE' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".xlsx"
            className="hidden"
          />

          {canEdit && (
            <button
              onClick={() => fileInputRef.current?.click()}
              title="Importar"
              aria-label="Importar"
              className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs"
            >
              <Upload className="w-4 h-4 text-slate-500" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            title="Exportar Relatório de Produtos (PDF / XLSX)"
            aria-label="Exportar Relatório de Produtos (PDF / XLSX)"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
          </button>

          {canEdit && (
            <>
              <button
                onClick={() => setIsCategoryModalOpen(true)}
                title="Categorias"
                aria-label="Categorias"
                className="toolbar-btn flex items-center justify-center gap-1.5 h-8 w-8 md:w-auto px-0 md:px-3 text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-lg hover:bg-purple-100 transition-colors cursor-pointer shrink-0"
              >
                <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline toolbar-btn-label">Categorias</span>
              </button>

              <button
                onClick={() => setIsMenuModalOpen(true)}
                title="Gerenciar Cardápios"
                aria-label="Gerenciar Cardápios"
                className="toolbar-btn flex items-center justify-center gap-1.5 h-8 w-8 md:w-auto px-0 md:px-3 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors cursor-pointer shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline toolbar-btn-label">Cardápios</span>
              </button>

              <button
                onClick={() => {
                  setEditingProduct({
                    sku: `SKU-${Math.floor(100 + Math.random() * 900)}`,
                    descricao: '',
                    fotoUrl: '/logo.jpg',
                    precoUnitario: 0,
                    unidade: 'UN',
                    categoriaId: defaultCategoryId,
                    tempoProducaoMinutos: 30,
                    ativo: true,
                    cardapioUnidades: [],
                    cardapioIds: []
                  });
                  setIsProductModalOpen(true);
                }}
                title="Novo Produto"
                aria-label="Novo Produto"
                className="toolbar-btn flex items-center justify-center gap-1.5 h-8 w-8 md:w-auto px-0 md:px-3.5 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-all shadow-sm active:scale-95 shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline toolbar-btn-label">Produto</span>
              </button>
            </>
          )}

          <button
            onClick={() => window.print()}
            title="Imprimir"
            aria-label="Imprimir"
            className="flex items-center justify-center h-8 w-8 p-0 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs"
          >
            <Printer className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filter & Sort + Search */}
      <div className="shrink-0 min-w-0 flex flex-col md:flex-row md:flex-wrap md:items-center justify-between md:bg-white/70 md:border-b md:border-[#e2e8f0] md:px-6 md:py-2.5 md:gap-3 print:hidden">
        {viewMode === 'GRID' ? (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex items-center w-full md:w-auto md:max-w-full min-w-0 overflow-hidden">
            <HybridFilterSort
              filterLabel="Categoria:"
              filterValue={selectedCategory}
              onFilterChange={setSelectedCategory}
              filterActive={selectedCategory !== 'TODAS'}
              filterOptions={[
                { value: 'TODAS', label: 'Todas as Categorias' },
                ...categories.filter(c => c.ativo).map(cat => ({ value: cat.id, label: cat.nome }))
              ]}
              secondFilterLabel="Status:"
              secondFilterValue={statusFilter}
              onSecondFilterChange={(v) => setStatusFilter(v as 'TODOS' | 'ATIVOS' | 'INATIVOS')}
              secondFilterActive={statusFilter !== 'TODOS'}
              secondFilterOptions={[
                { value: 'TODOS', label: 'Todos Status' },
                { value: 'ATIVOS', label: 'Ativos' },
                { value: 'INATIVOS', label: 'Inativos' }
              ]}
              thirdFilterLabel="Cardápio:"
              thirdFilterValue={menuFilter}
              onThirdFilterChange={setMenuFilter}
              thirdFilterActive={menuFilter !== 'TODOS'}
              thirdFilterOptions={[
                { value: 'TODOS', label: 'Todos Cardápios' },
                { value: 'VISIVEL_ALGUM', label: 'Visível em Algum' },
                { value: 'OCULTO', label: 'Oculto em Todos' },
                ...units.filter(u => u.ativo).map(u => ({
                  value: `UNIT::${u.id}`,
                  label: `Unidade: ${u.nome}`
                })),
                ...digitalMenus.filter(m => m.ativo).map(m => ({
                  value: `MENU::${m.id}`,
                  label: `Cardápio: ${m.nome}`
                }))
              ]}
              sortValue={sortBy}
              onSortChange={(v) => setSortBy(v as typeof sortBy)}
              sortOptions={[
                { value: 'NOME_ASC', label: 'Nome (A-Z)' },
                { value: 'NOME_DESC', label: 'Nome (Z-A)' },
                { value: 'SKU_ASC', label: 'SKU (A-Z)' },
                { value: 'PRECO_ASC', label: 'Menor Preço' },
                { value: 'PRECO_DESC', label: 'Maior Preço' },
                { value: 'TEMPO_ASC', label: 'Menor Tempo Prep.' }
              ]}
              groupValue={groupBy}
              onGroupChange={(v) => setGroupBy(v as 'CATEGORIA' | 'STATUS' | 'UNIDADE' | 'NENHUM')}
              groupOptions={[
                { value: 'CATEGORIA', label: 'Categoria' },
                { value: 'STATUS', label: 'Status' },
                { value: 'UNIDADE', label: 'Unidade' },
                { value: 'NENHUM', label: 'Sem Agrupamento' }
              ]}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
            />
          </div>
        ) : (
          <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 flex flex-wrap items-center gap-2 w-full md:w-auto min-w-0">
            <div
              className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
              title="Agrupar por"
            >
              <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as 'CATEGORIA' | 'STATUS' | 'UNIDADE' | 'NENHUM')}
                aria-label="Agrupar por"
                className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="CATEGORIA">Categoria</option>
                <option value="STATUS">Status</option>
                <option value="UNIDADE">Unidade</option>
                <option value="NENHUM">Sem Agrupamento</option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
            </div>

            {hideCategoria && (
              <div
                className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
                title="Categoria"
              >
                <Filter className={`w-3.5 h-3.5 shrink-0 ${selectedCategory !== 'TODAS' ? 'text-blue-600' : 'text-slate-500'}`} />
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  aria-label="Filtrar Categoria"
                  className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="TODAS">Todas as Categorias</option>
                  {categories.filter(c => c.ativo).map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.nome}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {hideStatus && (
              <div
                className="relative flex items-center gap-1.5 h-9 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-7 shadow-2xs shrink-0"
                title="Status"
              >
                <Filter className={`w-3.5 h-3.5 shrink-0 ${statusFilter !== 'TODOS' ? 'text-blue-600' : 'text-slate-500'}`} />
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'TODOS' | 'ATIVOS' | 'INATIVOS')}
                  aria-label="Filtrar Status"
                  className="appearance-none bg-transparent py-1 pr-4 -mr-4 text-xs leading-normal font-bold text-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="TODOS">Todos Status</option>
                  <option value="ATIVOS">Ativos</option>
                  <option value="INATIVOS">Inativos</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Limpar filtros"
                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpar filtros</span>
              </button>
            )}
          </div>
        )}

        <div className="bg-white/70 border-b border-[#e2e8f0] px-3 py-2 md:p-0 md:bg-transparent md:border-b-0 w-full md:flex-1 md:min-w-[140px] md:max-w-xs">
          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Buscar produto por nome ou SKU..."
          />
        </div>
      </div>

      {/* Products Grid or Table */}
      <div
        className={
          viewMode === 'TABLE'
            ? 'flex-1 min-h-0 min-w-0 flex flex-col p-3 sm:p-6 overflow-hidden'
            : 'flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden p-3 sm:p-6'
        }
      >
        <div
          id="print-report-area"
          className={
            viewMode === 'TABLE'
              ? 'bg-white border border-[#e2e8f0] rounded-xl shadow-xs overflow-auto max-w-full max-h-full min-h-0 print:overflow-visible print:max-h-none'
              : 'hidden print:block bg-white'
          }
        >
          <PrintReportHeader
            title="Produtos"
            badge={
              groupBy === 'CATEGORIA'
                ? 'Por Categoria'
                : groupBy === 'STATUS'
                ? 'Por Status'
                : groupBy === 'UNIDADE'
                ? 'Por Unidade'
                : 'Geral'
            }
            subtitle={`${filteredProducts.length} produto(s)`}
          />
          <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-50/95 border-b border-slate-200 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">
                    <ColumnFilterSortHeader
                      label="SKU"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'SKU_ASC', label: 'SKU (A-Z)', direction: 'asc' },
                        { value: 'SKU_DESC', label: 'SKU (Z-A)', direction: 'desc' },
                      ]}
                    />
                  </th>
                  <th className="py-3 px-4 font-semibold">
                    <ColumnFilterSortHeader
                      label="Produto"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'NOME_ASC', label: 'Nome (A-Z)', direction: 'asc' },
                        { value: 'NOME_DESC', label: 'Nome (Z-A)', direction: 'desc' },
                      ]}
                      searchValue={searchTerm}
                      searchPlaceholder="Nome ou SKU..."
                      onSearchChange={setSearchTerm}
                    />
                  </th>
                  {!hideCategoria && (
                    <th className="py-3 px-4 font-semibold">
                      <ColumnFilterSortHeader
                        label="Categoria"
                        sortValue={sortBy}
                        onSortChange={(v) => setSortBy(v as typeof sortBy)}
                        sortOptions={[
                          { value: 'CATEGORIA_ASC', label: 'Categoria (A-Z)', direction: 'asc' },
                          { value: 'CATEGORIA_DESC', label: 'Categoria (Z-A)', direction: 'desc' },
                        ]}
                        filterTitle="Categoria"
                        filterValue={selectedCategory}
                        filterDefaultValue="TODAS"
                        onFilterChange={setSelectedCategory}
                        filterOptions={[
                          { value: 'TODAS', label: 'Todas as Categorias' },
                          ...categories.filter(c => c.ativo).map(cat => ({ value: cat.id, label: cat.nome })),
                        ]}
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 font-semibold">
                    <ColumnFilterSortHeader
                      label="Cardápios"
                      sortValue={sortBy}
                      filterTitle="Cardápio"
                      filterValue={menuFilter}
                      onFilterChange={setMenuFilter}
                      filterOptions={[
                        { value: 'TODOS', label: 'Todos Cardápios' },
                        { value: 'VISIVEL_ALGUM', label: 'Visível em Algum' },
                        { value: 'OCULTO', label: 'Oculto em Todos' },
                        ...units.filter(u => u.ativo).map(u => ({
                          value: `UNIT::${u.id}`,
                          label: `Unidade: ${u.nome}`,
                        })),
                        ...digitalMenus.filter(m => m.ativo).map(m => ({
                          value: `MENU::${m.id}`,
                          label: `Cardápio: ${m.nome}`,
                        })),
                      ]}
                    />
                  </th>
                  <th className="py-3 px-4 font-semibold text-right">
                    <ColumnFilterSortHeader
                      label="Preço Unitário"
                      align="right"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'PRECO_ASC', label: 'Menor Preço ↑', direction: 'asc' },
                        { value: 'PRECO_DESC', label: 'Maior Preço ↓', direction: 'desc' },
                      ]}
                    />
                  </th>
                  <th className="py-3 px-4 font-semibold text-center">
                    <ColumnFilterSortHeader
                      label="Tempo Prep."
                      align="center"
                      sortValue={sortBy}
                      onSortChange={(v) => setSortBy(v as typeof sortBy)}
                      sortOptions={[
                        { value: 'TEMPO_ASC', label: 'Menor Tempo ↑', direction: 'asc' },
                        { value: 'TEMPO_DESC', label: 'Maior Tempo ↓', direction: 'desc' },
                      ]}
                    />
                  </th>
                  {!hideStatus && (
                    <th className="py-3 px-4 font-semibold text-center">
                      <ColumnFilterSortHeader
                        label="Status"
                        align="center"
                        sortValue={sortBy}
                        onSortChange={(v) => setSortBy(v as typeof sortBy)}
                        sortOptions={[
                          { value: 'STATUS_ASC', label: 'Ativos primeiro', direction: 'asc' },
                          { value: 'STATUS_DESC', label: 'Inativos primeiro', direction: 'desc' },
                        ]}
                        filterTitle="Status"
                        filterValue={statusFilter}
                        onFilterChange={(v) => setStatusFilter(v as 'TODOS' | 'ATIVOS' | 'INATIVOS')}
                        filterOptions={[
                          { value: 'TODOS', label: 'Todos Status' },
                          { value: 'ATIVOS', label: 'Ativos' },
                          { value: 'INATIVOS', label: 'Inativos' },
                        ]}
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 font-semibold text-right print:hidden">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={visibleColumnCount} className="py-10 text-center text-slate-400">
                      Nenhum produto encontrado.
                    </td>
                  </tr>
                ) : (
                  groupedProducts.map(group => {
                    const expanded = isGroupExpanded(group.label, groupBy !== 'NENHUM');
                    return (
                    <React.Fragment key={group.label}>
                      {groupBy !== 'NENHUM' && (
                        <tr
                          onClick={() => toggleGroup(group.label)}
                          className="bg-emerald-50 hover:bg-emerald-100/80 cursor-pointer transition-colors"
                        >
                          <td colSpan={visibleColumnCount} className="py-2 px-4 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-700">
                            <span className="inline-flex items-center gap-1.5">
                              {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                              <span>{group.label} ({group.items.length})</span>
                            </span>
                          </td>
                        </tr>
                      )}
                      {expanded && group.items.map(prod => {
                        const cat = categories.find(c => c.id === prod.categoriaId);
                        const isEditingRow = isProductModalOpen && editingProduct.id === prod.id;
                        return (
                          <tr
                            key={prod.id}
                            onClick={() => {
                              if (canEdit) {
                                setEditingProduct(prod);
                                setIsProductModalOpen(true);
                              }
                            }}
                            className={`transition-colors ${canEdit ? 'cursor-pointer ' : ''}${
                              isEditingRow
                                ? 'bg-brand-50/70 ring-1 ring-inset ring-brand-400 border-l-4 border-l-brand-600'
                                : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="py-3 px-4 font-mono text-slate-600 font-semibold">{prod.sku}</td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2.5">
                                <img
                                  src={prod.fotoUrl}
                                  alt={prod.descricao}
                                  className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                />
                                <span className="font-bold text-slate-900">{prod.descricao}</span>
                              </div>
                            </td>
                            {!hideCategoria && (
                            <td className="py-3 px-4">
                              <span className="text-[11px] font-medium text-brand-700 bg-brand-50 border border-brand-200/60 px-2 py-0.5 rounded-full">
                                {cat?.nome || 'Sobremesas'}
                              </span>
                            </td>
                            )}
                            <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                              {(() => {
                                const summary = getProductMenuSummary(prod, units, digitalMenus);
                                const printLabels = [...summary.unitLabels, ...summary.menuLabels];
                                const printNode = (
                                  <span className="hidden print:inline text-[11px] text-slate-700">
                                    {printLabels.length > 0 ? printLabels.join(', ') : 'Oculto'}
                                  </span>
                                );

                                if (!canEdit) {
                                  const allBadges = [
                                    ...summary.unitLabels.map(name => ({ kind: 'unit' as const, name })),
                                    ...summary.menuLabels.map(name => ({ kind: 'menu' as const, name })),
                                  ];
                                  return (
                                    <>
                                      {printNode}
                                      {allBadges.length === 0 ? (
                                        <span className="text-[10px] font-medium text-slate-400 italic print:hidden">
                                          Oculto
                                        </span>
                                      ) : (
                                        <div className="flex flex-wrap items-center gap-1 max-w-[260px] print:hidden">
                                          {allBadges.map((badge, idx) => (
                                            <span
                                              key={`${badge.kind}-${idx}-${badge.name}`}
                                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border truncate max-w-[120px] ${
                                                badge.kind === 'unit'
                                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                              }`}
                                              title={badge.name}
                                            >
                                              {badge.name}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </>
                                  );
                                }

                                const selectedUnitIds = Array.isArray(prod.cardapioUnidades)
                                  ? prod.cardapioUnidades
                                  : [];
                                const selectedMenuIds = Array.isArray(prod.cardapioIds)
                                  ? prod.cardapioIds
                                  : [];
                                const rowUnits = units.filter(
                                  u => u.ativo || selectedUnitIds.includes(u.id)
                                );
                                const rowMenus = digitalMenus.filter(
                                  m => m.ativo || selectedMenuIds.includes(m.id)
                                );
                                const toggleItems = [
                                  ...rowUnits.map(unit => ({
                                    key: `unit-${unit.id}`,
                                    label: `${unit.nome}${!unit.ativo ? ' (Inativa)' : ''}`,
                                    rawName: unit.nome,
                                    checked: selectedUnitIds.includes(unit.id),
                                    activeTone:
                                      'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200/80',
                                    inactiveTone:
                                      'hover:border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50/60',
                                    onToggle: () => onSaveProduct(toggleProductUnitMenu(prod, unit.id)),
                                  })),
                                  ...rowMenus.map(menu => ({
                                    key: `menu-${menu.id}`,
                                    label: `${menu.nome}${!menu.ativo ? ' (Inativo)' : ''}`,
                                    rawName: menu.nome,
                                    checked: selectedMenuIds.includes(menu.id),
                                    activeTone:
                                      'bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200/80',
                                    inactiveTone:
                                      'hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50/60',
                                    onToggle: () => onSaveProduct(toggleProductCustomMenu(prod, menu.id)),
                                  })),
                                ];

                                const totalAvailableActive =
                                  activeUnits.length + activeDigitalMenus.length;
                                const allActiveSelected =
                                  totalAvailableActive > 0 &&
                                  activeUnits.every(u => selectedUnitIds.includes(u.id)) &&
                                  activeDigitalMenus.every(m => selectedMenuIds.includes(m.id));
                                const inactiveProductSuffix = !prod.ativo
                                  ? ' (produto inativo: só aparecerá quando ativo)'
                                  : '';

                                return (
                                  <>
                                    {printNode}
                                    <div className="flex flex-wrap items-center gap-1 min-w-[180px] max-w-[320px] print:hidden">
                                      {toggleItems.length === 0 ? (
                                        <span className="text-[10px] font-medium text-slate-400 italic">
                                          Nenhum cardápio ativo
                                        </span>
                                      ) : (
                                        <>
                                          {toggleItems.map(item => {
                                            const actionTitle = item.checked
                                              ? `Remover de "${item.rawName}"${inactiveProductSuffix}`
                                              : `Associar a "${item.rawName}"${inactiveProductSuffix}`;
                                            return (
                                              <button
                                                key={item.key}
                                                type="button"
                                                aria-pressed={item.checked}
                                                aria-label={actionTitle}
                                                title={actionTitle}
                                                onClick={item.onToggle}
                                                className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-colors cursor-pointer max-w-[140px] ${
                                                  item.checked
                                                    ? `${item.activeTone}${!prod.ativo ? ' opacity-70' : ''}`
                                                    : `bg-white text-slate-400 border-slate-200 border-dashed ${item.inactiveTone}`
                                                }`}
                                              >
                                                {item.checked ? (
                                                  <Check className="w-2.5 h-2.5 shrink-0" />
                                                ) : (
                                                  <Plus className="w-2.5 h-2.5 shrink-0 opacity-75" />
                                                )}
                                                <span className="truncate">{item.label}</span>
                                              </button>
                                            );
                                          })}
                                          {totalAvailableActive > 1 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                onSaveProduct(
                                                  setProductAllAvailableMenus(
                                                    prod,
                                                    activeUnits.map(u => u.id),
                                                    activeDigitalMenus.map(m => m.id),
                                                    !allActiveSelected
                                                  )
                                                )
                                              }
                                              title={
                                                allActiveSelected
                                                  ? 'Remover produto de todos os cardápios'
                                                  : 'Associar produto a todos os cardápios disponíveis'
                                              }
                                              className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-slate-500 cursor-pointer transition-colors ${
                                                allActiveSelected
                                                  ? 'hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200'
                                                  : 'hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200'
                                              }`}
                                            >
                                              {allActiveSelected ? 'Limpar' : 'Todos'}
                                            </button>
                                          )}
                                        </>
                                      )}
                                    </div>
                                  </>
                                );
                              })()}
                            </td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                              R$ {formatCurrencyBR(prod.precoUnitario)}
                              {!hideUnidade && <span className="text-[10px] font-normal text-slate-500 ml-1">/{prod.unidade}</span>}
                            </td>
                            <td className="py-3 px-4 text-center font-mono text-slate-600">
                              {prod.tempoProducaoMinutos} min
                            </td>
                            {!hideStatus && (
                            <td className="py-3 px-4 text-center" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => canEdit && onSaveProduct({ ...prod, ativo: !prod.ativo })}
                                title={
                                  !canEdit
                                    ? 'Somente leitura'
                                    : prod.ativo
                                    ? 'Clique para inativar produto'
                                    : 'Clique para ativar produto'
                                }
                                className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border transition-colors ${
                                  canEdit ? 'cursor-pointer' : 'cursor-default opacity-90'
                                } ${
                                  prod.ativo
                                    ? 'bg-blue-100 text-blue-700 border-blue-200 hover:bg-blue-200/80'
                                    : 'bg-red-100 text-red-700 border-red-200 hover:bg-red-200/80'
                                }`}
                              >
                                {prod.ativo ? 'Ativo' : 'Inativo'}
                              </button>
                            </td>
                            )}
                            <td className="py-3 px-4 text-right print:hidden" onClick={(e) => e.stopPropagation()}>
                              {canEdit && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  onClick={() => {
                                    if (confirm(`Deseja excluir o produto "${prod.descricao}"?`)) {
                                      onDeleteProduct(prod.id);
                                    }
                                  }}
                                  className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                                  title="Excluir Produto"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
        </div>
        {viewMode === 'GRID' && (
        <div className="space-y-6 print:hidden">
          {groupedProducts.length === 0 ? (
            <div className="bg-white border border-[#e2e8f0] rounded-xl p-10 text-center text-xs text-slate-400">
              Nenhum produto encontrado com os filtros atuais.
            </div>
          ) : (
            groupedProducts.map(group => {
            const expanded = isGroupExpanded(group.label, groupBy !== 'NENHUM');
            return (
            <div key={group.label} className="space-y-3">
              {groupBy !== 'NENHUM' && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.label)}
                  className="w-full flex items-center justify-between px-3 py-2 bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 rounded-lg cursor-pointer transition-colors"
                >
                  <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    <span>{group.label}</span>
                  </h2>
                  <span className="text-[11px] font-mono font-semibold text-slate-600">
                    {group.items.length} item(ns)
                  </span>
                </button>
              )}
              {expanded && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {group.items.map(prod => {
                  const cat = categories.find(c => c.id === prod.categoriaId);
                  const isEditingCard = isProductModalOpen && editingProduct.id === prod.id;
                  return (
                    <div
                      key={prod.id}
                      onClick={() => {
                        if (canEdit) {
                          setEditingProduct(prod);
                          setIsProductModalOpen(true);
                        }
                      }}
                      className={`border rounded-xl min-w-0 overflow-hidden shadow-xs hover:shadow-sm transition-all flex flex-col justify-between ${
                        canEdit ? 'cursor-pointer hover:border-brand-400 ' : ''
                      }${
                        isEditingCard
                          ? 'bg-brand-50/70 border-brand-400 ring-2 ring-brand-500 shadow-md'
                          : 'bg-white border-[#e2e8f0]'
                      }`}
                    >
                      <div>
                        {/* Image container */}
                        <div className="h-28 w-full overflow-hidden bg-slate-100 relative group">
                          <img
                            src={prod.fotoUrl}
                            alt={prod.descricao}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute top-1.5 left-1.5 flex gap-1">
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-md bg-slate-900/80 text-white backdrop-blur-xs font-semibold">
                              {prod.sku}
                            </span>
                          </div>
                        </div>

                        {/* Body Content */}
                        <div className="p-2.5">
                          {(!hideCategoria || !hideStatus) && (
                          <div className="flex items-center flex-wrap gap-1 mb-1">
                            {!hideCategoria && (
                            <span className="text-[9px] font-medium text-brand-700 bg-brand-50 border border-brand-200/60 px-1.5 py-0.5 rounded-full inline-block">
                              {cat?.nome || 'Sobremesas'}
                            </span>
                            )}
                            {!hideStatus && (
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (canEdit) onSaveProduct({ ...prod, ativo: !prod.ativo });
                              }}
                              title={
                                !canEdit
                                  ? 'Somente leitura'
                                  : prod.ativo
                                  ? 'Clique para inativar produto'
                                  : 'Clique para ativar produto'
                              }
                              className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full border transition-colors ${
                                canEdit ? 'cursor-pointer' : 'cursor-default opacity-90'
                              } ${
                                prod.ativo
                                  ? 'bg-blue-100 text-blue-700 border-blue-200 hover:bg-blue-200/90'
                                  : 'bg-red-100 text-red-700 border-red-200 hover:bg-red-200/90'
                              }`}
                            >
                              {prod.ativo ? 'Ativo' : 'Inativo'}
                            </button>
                            )}
                          </div>
                          )}
                          <h3 className="text-[11px] font-bold text-slate-900 line-clamp-2 leading-tight">
                            {prod.descricao}
                          </h3>
                          {(() => {
                            if (!canEdit) {
                              const summary = getProductMenuSummary(prod, units, digitalMenus);
                              const allBadges = [
                                ...summary.unitLabels.map(name => ({ kind: 'unit' as const, name })),
                                ...summary.menuLabels.map(name => ({ kind: 'menu' as const, name })),
                              ];
                              if (allBadges.length === 0) {
                                return (
                                  <p className="mt-1.5 text-[10px] text-slate-400 italic truncate">
                                    Oculto nos cardápios
                                  </p>
                                );
                              }
                              const visibleBadges = allBadges.slice(0, 2);
                              const extraCount = allBadges.length - visibleBadges.length;
                              return (
                                <div className="mt-1.5 flex flex-wrap items-center gap-1 min-w-0">
                                  {visibleBadges.map((badge, idx) => (
                                    <span
                                      key={`${badge.kind}-${idx}-${badge.name}`}
                                      className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full border truncate max-w-[96px] ${
                                        badge.kind === 'unit'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                      }`}
                                      title={badge.name}
                                    >
                                      {badge.name}
                                    </span>
                                  ))}
                                  {extraCount > 0 && (
                                    <span
                                      className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200"
                                      title={allBadges.map(b => b.name).join(', ')}
                                    >
                                      +{extraCount}
                                    </span>
                                  )}
                                </div>
                              );
                            }

                            const selectedUnitIds = Array.isArray(prod.cardapioUnidades)
                              ? prod.cardapioUnidades
                              : [];
                            const selectedMenuIds = Array.isArray(prod.cardapioIds)
                              ? prod.cardapioIds
                              : [];
                            const rowUnits = units.filter(
                              u => u.ativo || selectedUnitIds.includes(u.id)
                            );
                            const rowMenus = digitalMenus.filter(
                              m => m.ativo || selectedMenuIds.includes(m.id)
                            );
                            const toggleItems = [
                              ...rowUnits.map(unit => ({
                                key: `unit-${unit.id}`,
                                label: `${unit.nome}${!unit.ativo ? ' (Inativa)' : ''}`,
                                rawName: unit.nome,
                                checked: selectedUnitIds.includes(unit.id),
                                activeTone:
                                  'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200/80',
                                inactiveTone:
                                  'hover:border-emerald-300 hover:text-emerald-700 hover:bg-emerald-50/60',
                                onToggle: () => onSaveProduct(toggleProductUnitMenu(prod, unit.id)),
                              })),
                              ...rowMenus.map(menu => ({
                                key: `menu-${menu.id}`,
                                label: `${menu.nome}${!menu.ativo ? ' (Inativo)' : ''}`,
                                rawName: menu.nome,
                                checked: selectedMenuIds.includes(menu.id),
                                activeTone:
                                  'bg-indigo-100 text-indigo-800 border-indigo-300 hover:bg-indigo-200/80',
                                inactiveTone:
                                  'hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50/60',
                                onToggle: () => onSaveProduct(toggleProductCustomMenu(prod, menu.id)),
                              })),
                            ];

                            const totalAvailableActive =
                              activeUnits.length + activeDigitalMenus.length;
                            const allActiveSelected =
                              totalAvailableActive > 0 &&
                              activeUnits.every(u => selectedUnitIds.includes(u.id)) &&
                              activeDigitalMenus.every(m => selectedMenuIds.includes(m.id));
                            const inactiveProductSuffix = !prod.ativo
                              ? ' (produto inativo: só aparecerá quando ativo)'
                              : '';

                            return (
                              <div
                                className="mt-2 pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1 min-w-0 max-w-full"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {toggleItems.length === 0 ? (
                                  <span className="text-[10px] font-medium text-slate-400 italic">
                                    Nenhum cardápio ativo
                                  </span>
                                ) : (
                                  <>
                                    {toggleItems.map(item => {
                                      const actionTitle = item.checked
                                        ? `Remover de "${item.rawName}"${inactiveProductSuffix}`
                                        : `Associar a "${item.rawName}"${inactiveProductSuffix}`;
                                      return (
                                        <button
                                          key={item.key}
                                          type="button"
                                          aria-pressed={item.checked}
                                          aria-label={actionTitle}
                                          title={actionTitle}
                                          onClick={item.onToggle}
                                          className={`inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-full border transition-colors cursor-pointer max-w-[110px] ${
                                            item.checked
                                              ? `${item.activeTone}${!prod.ativo ? ' opacity-70' : ''}`
                                              : `bg-white text-slate-400 border-slate-200 border-dashed ${item.inactiveTone}`
                                          }`}
                                        >
                                          {item.checked ? (
                                            <Check className="w-2.5 h-2.5 shrink-0" />
                                          ) : (
                                            <Plus className="w-2.5 h-2.5 shrink-0 opacity-75" />
                                          )}
                                          <span className="truncate">{item.label}</span>
                                        </button>
                                      );
                                    })}
                                    {totalAvailableActive > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onSaveProduct(
                                            setProductAllAvailableMenus(
                                              prod,
                                              activeUnits.map(u => u.id),
                                              activeDigitalMenus.map(m => m.id),
                                              !allActiveSelected
                                            )
                                          )
                                        }
                                        title={
                                          allActiveSelected
                                            ? 'Remover produto de todos os cardápios'
                                            : 'Associar produto a todos os cardápios disponíveis'
                                        }
                                        className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-slate-500 cursor-pointer transition-colors ${
                                          allActiveSelected
                                            ? 'hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200'
                                            : 'hover:text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200'
                                        }`}
                                      >
                                        {allActiveSelected ? 'Limpar' : 'Todos'}
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Footer with Price and Actions */}
                      <div className="p-2.5 pt-1.5 border-t border-slate-100 flex items-center justify-between mt-1">
                        <div>
                          <span className="text-[9px] text-slate-400 block">Preço</span>
                          <span className="text-xs font-mono font-bold text-slate-900">
                            R$ {formatCurrencyBR(prod.precoUnitario)}
                            {!hideUnidade && <span className="text-[9px] font-normal text-slate-500 ml-0.5">/{prod.unidade}</span>}
                          </span>
                        </div>

                        {canEdit && (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            onClick={() => {
                              if (confirm(`Deseja excluir o produto "${prod.descricao}"?`)) {
                                onDeleteProduct(prod.id);
                              }
                            }}
                            className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Excluir Produto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
            );
            })
          )}
        </div>
        )}
      </div>

      {/* CREATE / EDIT PRODUCT MODAL */}
      {isProductModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-[60] p-2 sm:p-4">
          <div className="bg-white rounded-xl sm:rounded-2xl shadow-xl w-full max-w-lg max-h-[94dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-sm font-bold text-slate-900 font-sans">
                {editingProduct.id ? 'Editar Produto' : 'Cadastrar Novo Produto'}
              </h2>
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 sm:p-5 space-y-2.5 sm:space-y-3.5 text-xs overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                <div className="min-w-0">
                  <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Código SKU</label>
                  <input
                    type="text"
                    value={editingProduct.sku || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, sku: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono"
                  />
                </div>
                <div className="min-w-0">
                  <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Categoria</label>
                  <select
                    value={
                      editingProduct.categoriaId &&
                      (activeCategories.some(c => c.id === editingProduct.categoriaId) ||
                        (editingProduct.id && categories.some(c => c.id === editingProduct.categoriaId)))
                        ? editingProduct.categoriaId
                        : defaultCategoryId
                    }
                    onChange={(e) => setEditingProduct({ ...editingProduct, categoriaId: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                  >
                    {editingProduct.id &&
                      editingProduct.categoriaId &&
                      !activeCategories.some(c => c.id === editingProduct.categoriaId) &&
                      categories
                        .filter(c => c.id === editingProduct.categoriaId)
                        .map(c => (
                          <option key={c.id} value={c.id}>{c.nome} (Inativa)</option>
                        ))}
                    {activeCategories.map(c => (
                      <option key={c.id} value={c.id}>{c.nome}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Descrição do Produto *</label>
                <input
                  type="text"
                  placeholder="Ex: Torta Holandesa com Chocolate Meio Amargo"
                  value={editingProduct.descricao || ''}
                  onChange={(e) => setEditingProduct({ ...editingProduct, descricao: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div className="min-w-0">
                  <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Preço Unit. (R$) *</label>
                  <CurrencyInput
                    value={editingProduct.precoUnitario || 0}
                    onChangeValue={(val) => setEditingProduct({ ...editingProduct, precoUnitario: val })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono font-bold"
                  />
                </div>
                <div className="min-w-0">
                  <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Unidade</label>
                  <select
                    value={editingProduct.unidade}
                    onChange={(e) => setEditingProduct({ ...editingProduct, unidade: e.target.value as ProductUnit })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                  >
                    <option value="UN">UN (Unidade)</option>
                    <option value="KG">KG (Quilo)</option>
                    <option value="G">G (Gramas)</option>
                    <option value="CENTO">CENTO (100 un)</option>
                    <option value="CX">CX (Caixa)</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Tempo (min)</label>
                  <input
                    type="number"
                    value={editingProduct.tempoProducaoMinutos || 30}
                    onChange={(e) => setEditingProduct({ ...editingProduct, tempoProducaoMinutos: Number(e.target.value) })}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-0.5 sm:mb-1 truncate">Imagem / Foto do Produto</label>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2">
                  <input
                    type="text"
                    placeholder="https://... ou selecione um arquivo local"
                    value={editingProduct.fotoUrl || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, fotoUrl: e.target.value })}
                    className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 font-mono text-[11px]"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    ref={productImageFileRef}
                    onChange={handleProductImageFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => productImageFileRef.current?.click()}
                    className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg shrink-0 transition-colors cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-brand-600" />
                    <span>Arquivo Local</span>
                  </button>
                </div>
                {editingProduct.fotoUrl && (
                  <div className="mt-2 w-16 h-16 sm:w-20 sm:h-20 rounded-lg overflow-hidden border border-slate-200">
                    <img src={editingProduct.fotoUrl} alt="Preview" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1 sm:pt-2">
                <input
                  type="checkbox"
                  id="prod-ativo"
                  checked={editingProduct.ativo}
                  onChange={(e) => setEditingProduct({ ...editingProduct, ativo: e.target.checked })}
                  className="rounded text-brand-600 focus:ring-brand-500"
                />
                <label htmlFor="prod-ativo" className="font-medium text-slate-800">
                  Produto Ativo no Cardápio para Venda
                </label>
              </div>

              {/* Exibição nos Cardápios Digitais (Opt-in por Unidade e Cardápio Personalizado) */}
              {(() => {
                const selectedUnitIds = Array.isArray(editingProduct.cardapioUnidades)
                  ? editingProduct.cardapioUnidades
                  : [];
                const selectedMenuIds = Array.isArray(editingProduct.cardapioIds)
                  ? editingProduct.cardapioIds
                  : [];

                const selectableUnits = units.filter(
                  u => u.ativo || selectedUnitIds.includes(u.id)
                );
                const selectableMenus = digitalMenus.filter(
                  m => m.ativo || selectedMenuIds.includes(m.id)
                );

                const toggleUnitVisibility = (unitId: string) => {
                  const next = selectedUnitIds.includes(unitId)
                    ? selectedUnitIds.filter(id => id !== unitId)
                    : [...selectedUnitIds, unitId];
                  setEditingProduct(prev => ({ ...prev, cardapioUnidades: next }));
                };

                const toggleMenuVisibility = (menuId: string) => {
                  const next = selectedMenuIds.includes(menuId)
                    ? selectedMenuIds.filter(id => id !== menuId)
                    : [...selectedMenuIds, menuId];
                  setEditingProduct(prev => ({ ...prev, cardapioIds: next }));
                };

                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 sm:p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>Exibição nos Cardápios Digitais</span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Oculto nos cardápios digitais até ser marcado abaixo.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct(prev => ({
                              ...prev,
                              cardapioUnidades: units.filter(u => u.ativo).map(u => u.id),
                              cardapioIds: digitalMenus.filter(m => m.ativo).map(m => m.id),
                            }))
                          }
                          className="px-2 py-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer transition-colors"
                        >
                          Marcar todos
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingProduct(prev => ({
                              ...prev,
                              cardapioUnidades: [],
                              cardapioIds: [],
                            }))
                          }
                          className="px-2 py-1 text-[10px] font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-md cursor-pointer transition-colors"
                        >
                          Limpar
                        </button>
                      </div>
                    </div>

                    {editingProduct.ativo === false && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 font-medium">
                        Produto inativo: mesmo marcado nos cardápios, só aparecerá quando estiver ativo.
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Cardápios por Unidade / Loja
                      </span>
                      {selectableUnits.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">Nenhuma unidade ativa cadastrada.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {selectableUnits.map(unit => {
                            const checked = selectedUnitIds.includes(unit.id);
                            return (
                              <label
                                key={unit.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors select-none ${
                                  checked
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 shadow-2xs'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100/70'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleUnitVisibility(unit.id)}
                                  className="rounded text-emerald-600 focus:ring-emerald-500"
                                />
                                <span>{unit.tipo === 'CENTRAL' ? '🏭' : '🏪'} {unit.nome}</span>
                                {!unit.ativo && (
                                  <span className="text-[9px] text-slate-400">(Inativa)</span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                      <div className="flex items-center justify-between gap-2">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Cardápios Personalizados / Temáticos
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsMenuModalOpen(true)}
                          className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 underline cursor-pointer"
                        >
                          Gerenciar cardápios
                        </button>
                      </div>
                      {selectableMenus.length === 0 ? (
                        <p className="text-[11px] text-slate-500">
                          Nenhum cardápio personalizado criado.{' '}
                          <button
                            type="button"
                            onClick={() => setIsMenuModalOpen(true)}
                            className="font-bold text-indigo-700 hover:underline cursor-pointer"
                          >
                            Criar primeiro cardápio
                          </button>
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {selectableMenus.map(menu => {
                            const checked = selectedMenuIds.includes(menu.id);
                            return (
                              <label
                                key={menu.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors select-none ${
                                  checked
                                    ? 'bg-indigo-50 border-indigo-400 text-indigo-900 shadow-2xs'
                                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100/70'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleMenuVisibility(menu.id)}
                                  className="rounded text-indigo-600 focus:ring-indigo-500"
                                />
                                <span>{menu.nome}</span>
                                {!menu.ativo && (
                                  <span className="text-[9px] text-slate-400">(Inativo)</span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="px-3.5 py-2.5 sm:px-6 sm:py-3 bg-[#f8f9ff] border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                onClick={() => setIsProductModalOpen(false)}
                className="px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveProduct}
                className="px-4 sm:px-5 py-1.5 sm:py-2 text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-lg shadow-sm"
              >
                Salvar Produto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CATEGORIES MANAGEMENT MODAL */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-[60] p-2 sm:p-4">
          <div className="bg-white rounded-xl sm:rounded-2xl shadow-xl w-full max-w-md max-h-[94dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-sm font-bold text-slate-900 font-sans">
                Gerenciar Categorias de Produtos
              </h2>
              <button
                onClick={() => setIsCategoryModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 sm:p-5 space-y-2.5 sm:space-y-4 text-xs overflow-y-auto">
              <div className="flex gap-1.5 sm:gap-2">
                <input
                  type="text"
                  placeholder="Nova Categoria (ex: Diet / Zero Açúcar)"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="px-3 py-1.5 sm:py-2 bg-brand-600 text-white rounded-lg font-bold hover:bg-brand-700 shrink-0"
                >
                  Adicionar
                </button>
              </div>

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {categories.map(cat => (
                  <div
                    key={cat.id}
                    className={`p-2 sm:p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 ${
                      !cat.ativo ? 'bg-slate-50/70 opacity-75' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-semibold truncate ${
                          cat.ativo ? 'text-slate-800' : 'text-slate-400 line-through'
                        }`}
                      >
                        {cat.nome}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                          cat.ativo
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {cat.ativo ? 'Ativa' : 'Inativa'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSaveCategory({ ...cat, ativo: !cat.ativo })}
                        title={cat.ativo ? 'Inativar categoria' : 'Ativar categoria'}
                        className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                          cat.ativo
                            ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                            : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                        }`}
                      >
                        <Power className="w-3 h-3" />
                        <span>{cat.ativo ? 'Inativar' : 'Ativar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Excluir a categoria "${cat.nome}"?`)) {
                            onDeleteCategory(cat.id);
                          }
                        }}
                        title="Excluir categoria"
                        className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-3.5 py-2.5 sm:px-6 sm:py-3 bg-[#f8f9ff] border-t border-slate-200 flex justify-end shrink-0">
              <button
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM DIGITAL MENUS MANAGEMENT MODAL */}
      {isMenuModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center z-[70] p-2 sm:p-4">
          <div className="bg-white rounded-xl sm:rounded-2xl shadow-xl w-full max-w-lg max-h-[94dvh] sm:max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-3.5 py-2.5 sm:px-6 sm:py-4 bg-[#f8f9ff] border-b border-slate-200 flex items-center justify-between shrink-0">
              <h2 className="text-sm font-bold text-slate-900 font-sans flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-emerald-600" />
                <span>Gerenciar Cardápios Personalizados</span>
              </h2>
              <button
                onClick={() => setIsMenuModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 sm:p-5 space-y-3 text-xs overflow-y-auto">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 sm:p-3 space-y-2">
                <div className="flex flex-col sm:flex-row gap-1.5 sm:gap-2">
                  <input
                    type="text"
                    placeholder="Nome do Cardápio (ex: Páscoa, Natal, Corporativo)"
                    value={newMenuName}
                    onChange={(e) => setNewMenuName(e.target.value)}
                    className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2"
                  />
                  <button
                    type="button"
                    onClick={handleAddDigitalMenu}
                    disabled={!newMenuName.trim()}
                    className="px-3 py-1.5 sm:py-2 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700 disabled:opacity-50 shrink-0 cursor-pointer"
                  >
                    Criar Cardápio
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Descrição opcional exibida no topo do cardápio (ex: Seleção especial de ovos e caramelos)"
                  value={newMenuDescription}
                  onChange={(e) => setNewMenuDescription(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg p-1.5 sm:p-2 text-[11px]"
                />
                {newMenuName.trim() && (
                  <p className="text-[10px] font-mono text-slate-500 truncate">
                    Link gerado: {window.location.origin}/?cardapio=1&amp;menu={slugifyMenuName(newMenuName)}
                  </p>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {digitalMenus.length === 0 ? (
                  <div className="p-5 text-center text-slate-400">
                    Nenhum cardápio personalizado cadastrado ainda.
                  </div>
                ) : (
                  digitalMenus.map(menu => {
                    const assignedCount = products.filter(
                      p => Array.isArray(p.cardapioIds) && p.cardapioIds.includes(menu.id)
                    ).length;
                    const menuUrl = `${window.location.origin}/?cardapio=1&menu=${encodeURIComponent(menu.slug)}`;
                    return (
                      <div
                        key={menu.id}
                        className={`p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-50 ${
                          !menu.ativo ? 'bg-slate-50/70 opacity-75' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span
                              className={`font-bold truncate ${
                                menu.ativo ? 'text-slate-900' : 'text-slate-400 line-through'
                              }`}
                            >
                              {menu.nome}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                                menu.ativo
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {menu.ativo ? 'Ativo' : 'Inativo'}
                            </span>
                            <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                              {assignedCount} {assignedCount === 1 ? 'produto' : 'produtos'}
                            </span>
                          </div>
                          {menu.descricao && (
                            <p className="text-[11px] text-slate-500 truncate">{menu.descricao}</p>
                          )}
                          <p className="text-[10px] font-mono text-slate-400 truncate">
                            ?cardapio=1&amp;menu={menu.slug}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(menuUrl);
                              setCopiedMenuId(menu.id);
                              setTimeout(() => setCopiedMenuId(null), 2000);
                            }}
                            title="Copiar link deste cardápio"
                            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                          >
                            {copiedMenuId === menu.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Link</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onSaveDigitalMenu({ ...menu, ativo: !menu.ativo })}
                            title={menu.ativo ? 'Inativar cardápio' : 'Ativar cardápio'}
                            className={`flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                              menu.ativo
                                ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200'
                                : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            <span>{menu.ativo ? 'Inativar' : 'Ativar'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Excluir o cardápio "${menu.nome}"?`)) {
                                onDeleteDigitalMenu(menu.id);
                              }
                            }}
                            title="Excluir cardápio"
                            className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="px-3.5 py-2.5 sm:px-6 sm:py-3 bg-[#f8f9ff] border-t border-slate-200 flex justify-end shrink-0">
              <button
                onClick={() => setIsMenuModalOpen(false)}
                className="px-4 py-1.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      <ProdutosReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        allProducts={products}
        filteredProducts={filteredProducts}
        categories={categories}
        initialCategoryFilter={selectedCategory}
        initialStatusFilter={statusFilter}
        initialGroupBy={groupBy}
        searchTerm={searchTerm}
      />
    </div>
  );
};
