import { DigitalMenu, Product, StoreUnit } from '../types';

/**
 * Generates a URL-safe slug from a custom digital menu name.
 */
export function slugifyMenuName(name: string): string {
  const normalized = (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'cardapio';
}

/**
 * Returns true if the active product is explicitly enabled for the given unit's digital menu.
 * Strict opt-in: products without the unit ID in `cardapioUnidades` remain hidden.
 */
export function isProductVisibleInUnitMenu(
  product: Product,
  unitId?: string | null
): boolean {
  return Boolean(
    product.ativo &&
      unitId &&
      Array.isArray(product.cardapioUnidades) &&
      product.cardapioUnidades.includes(unitId)
  );
}

/**
 * Returns true if the active product is explicitly enabled for the given custom digital menu.
 * Strict opt-in: products without the menu ID in `cardapioIds` remain hidden.
 */
export function isProductVisibleInCustomMenu(
  product: Product,
  menuId?: string | null
): boolean {
  return Boolean(
    product.ativo &&
      menuId &&
      Array.isArray(product.cardapioIds) &&
      product.cardapioIds.includes(menuId)
  );
}

/**
 * Filters products visible for a specific unit menu or custom digital menu.
 * When `menuId` is provided, checks custom menu membership; otherwise checks unit menu membership.
 */
export function filterProductsForCardapio(
  products: Product[],
  options: { unitId?: string | null; menuId?: string | null }
): Product[] {
  if (options.menuId) {
    return products.filter(p => isProductVisibleInCustomMenu(p, options.menuId));
  }
  return products.filter(p => isProductVisibleInUnitMenu(p, options.unitId));
}

/**
 * Summarizes all valid unit menus and custom menus assigned to a product.
 */
export function getProductMenuSummary(
  product: Product,
  units: StoreUnit[],
  menus: DigitalMenu[]
): { unitLabels: string[]; menuLabels: string[]; totalCount: number } {
  const unitMap = new Map(units.map(u => [u.id, u.nome]));
  const menuMap = new Map(menus.map(m => [m.id, m.nome]));

  const unitLabels = Array.isArray(product.cardapioUnidades)
    ? product.cardapioUnidades
        .map(id => unitMap.get(id))
        .filter((name): name is string => Boolean(name))
    : [];

  const menuLabels = Array.isArray(product.cardapioIds)
    ? product.cardapioIds
        .map(id => menuMap.get(id))
        .filter((name): name is string => Boolean(name))
    : [];

  return {
    unitLabels,
    menuLabels,
    totalCount: unitLabels.length + menuLabels.length,
  };
}

function toggleIdInList(list: string[] | undefined, targetId: string): string[] {
  const current = Array.isArray(list) ? list : [];
  return current.includes(targetId)
    ? current.filter(id => id !== targetId)
    : [...current, targetId];
}

/**
 * Toggles a store unit's digital menu visibility on a product without mutating the original object.
 */
export function toggleProductUnitMenu(product: Product, unitId: string): Product {
  return {
    ...product,
    cardapioUnidades: toggleIdInList(product.cardapioUnidades, unitId),
  };
}

/**
 * Toggles a custom digital menu visibility on a product without mutating the original object.
 */
export function toggleProductCustomMenu(product: Product, menuId: string): Product {
  return {
    ...product,
    cardapioIds: toggleIdInList(product.cardapioIds, menuId),
  };
}

/**
 * Associates a product with all active unit and custom menus, or clears all associations.
 */
export function setProductAllAvailableMenus(
  product: Product,
  activeUnitIds: string[],
  activeMenuIds: string[],
  selectAll: boolean
): Product {
  if (!selectAll) {
    return {
      ...product,
      cardapioUnidades: [],
      cardapioIds: [],
    };
  }
  return {
    ...product,
    cardapioUnidades: Array.from(new Set(activeUnitIds)),
    cardapioIds: Array.from(new Set(activeMenuIds)),
  };
}
