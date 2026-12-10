---
name: prospect-import-quality
description: >-
  Guides the quality analysis of prospecting contact imports (.xlsx, .xls, .csv) to detect duplicates, existing customers, non-individual (PJ/company) entries, and non-Brazilian phone numbers, and prompt the operator at import time whether to import flagged items. Use whenever modifying prospect parsing, phone validation, PJ heuristics, or ImportarProspectsModal.
---

# Prospect Import Quality Analysis (`prospect-import-quality`)

Use this skill whenever maintaining or extending prospecting spreadsheet analysis in JuJu Delivery (Beju Caramelos).

---

## 1. The Five Quality Categories

Every non-empty row with at least 8 dialable digits is analyzed by [`classifyProspectMatrix()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/utils/prospectParser.ts) (and existing awaiting prospects by [`analyzeExistingProspectsQuality()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/utils/prospectParser.ts)) and classified into clean (`validNew` / `cleanCount`) or flagged (`flaggedCandidates` / `flagged`) with one or more of the following flags:

1. **`DUPLICADO`** (Duplicado na planilha ou já importado em Prospecção):
   - Matches another row earlier in the same spreadsheet (`duplicateSource: 'FILE'`, referencing `Linha #N`) OR matches an existing record in `crm_prospects.telefone_normalizado` (`duplicateSource: 'PROSPECTS'`, referencing the existing prospect's name).
2. **`JA_CLIENTE`** (Já consta na Base de Clientes):
   - Normalized phone matches `customers` (`existingCustomerId`, `existingCustomerName`).
3. **`NAO_PF`** (Não é Pessoa Física — PJ, empresa, marca ou canal institucional):
   - Detected via [`detectNonIndividualName()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery-crm/src/utils/prospectParser.ts):
     - CNPJ pattern (`\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}`)
     - Social/web handles (`@handle`, `www.`, `.com`, `.com.br`)
     - Corporate suffixes (`ltda`, `me`, `mei`, `eireli`, `epp`, `slu`, `s/a`, `s.a`, `cia`, `inc`, `llc`, `corp`, `holding`)
     - Commercial/institutional keywords (e.g., `padaria`, `cafeteria`, `cafe`, `bistro`, `restaurante`, `doceria`, `confeitaria`, `emporio`, `mercado`, `supermercado`, `loja`, `boutique`, `atacado`, `distribuidora`, `eventos`, `buffet`, `hotel`, `pousada`, `agencia`, `studio`, `clinica`, `escritorio`, `imobiliaria`, `farmacia`, `academia`, `escola`, `salao`, `igreja`, `associacao`, `fundacao`, `instituto`, `condominio`, `prefeitura`, `cooperativa`, `grupo`, `delivery`, `festas`, `presentes`, `chocolates`, `doces`, `bolos`, `gourmet`).
   - Avoid matching common personal names or initials; keep keyword matching on normalized word boundaries.
4. **`TELEFONE_EXTERIOR`** (Telefone fora do padrão do Brasil):
   - Detected via [`analyzePhoneForProspectImport()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/utils/prospectParser.ts):
     - Explicit international DDI (`+XX` or `00XX` where `XX !== 55`), e.g. `+1` (EUA/Canadá), `+351` (Portugal), `+44` (Reino Unido), `+54` (Argentina), `+598` (Uruguai), `+595` (Paraguai), `+56` (Chile), etc. **Never** prepend `55` to explicit non-BR DDI numbers.
     - Local 10–11 digit numbers whose 2-digit DDD is not in the valid Brazilian ANATEL DDD set (`11–19, 21, 22, 24, 27, 28, 31–35, 37, 38, 41–49, 51, 53–55, 61–69, 71, 73–75, 77, 79, 81–89, 91–99`), or `>= 12` digits not starting with `55`.
   - Rows with `< 8` digits remain truly invalid (`invalidRowsCount`) and cannot be dialed.
5. **`NOME_ESTRANHO`** (Nome estranho ou suspeito para Pessoa Física):
   - Detected via [`detectStrangePersonName()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/utils/prospectParser.ts) when the entry is not already flagged as `NAO_PF`:
     - Empty/single-letter names, emails in the name field, emojis/pictographs, unusual symbols, digits/phone numbers in the name, street/address prefixes (`Rua`, `Av.`, `CEP`, etc.), generic non-personal labels (`Cliente`, `Contato`, `Lead`, `Motoboy`, `Teste`, `WhatsApp`, etc.), repeated consecutive characters, >6-word sentences, loose initials (`J R`), or 4+ letter tokens with zero vowels.

---

## 2. Post-Import Cleanup Flow (`Higienizar` in `Contatos Aguardando`)

In [`CrmProspeccaoTab.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/components/CrmProspeccaoTab.tsx) and [`LimparProspectsModal.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery/src/components/LimparProspectsModal.tsx):

- **Never silently delete** existing awaiting prospects.
- The **Higienizar** button analyzes the current `aguardandoProspects` list via `analyzeExistingProspectsQuality(aguardandoProspects, prospects, customers)` and opens `LimparProspectsModal` with category-level toggles, search/filter pills, and per-item checkboxes so the operator can confirm eliminating non-PF entries, existing customers, strange names, duplicates, or non-Brazilian numbers (or moving them to `NAO_CONTATAR` when lacking Admin delete permission).

---

## 3. Mandatory Import-Time UX Contract

In [`ImportarProspectsModal.tsx`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery-crm/src/components/ImportarProspectsModal.tsx):

- **Never silently discard** flagged contacts without telling the operator.
- By default, only clean contacts (`validNew`) are queued for import (`selectedFlaggedKeys` starts empty).
- Whenever `flaggedCandidates.length > 0`, display the **Análise de Qualidade** confirmation panel asking explicitly whether the user wants to import those items:
  - Provide **category-level toggles** (`Duplicados`, `Já na Base de Clientes`, `Não Pessoa Física`, `Telefones fora do Brasil`) for fast bulk opt-in/opt-out.
  - Provide an **item-by-item filterable table** with individual checkboxes, color-coded badges, and exact detection reasons so the user can inspect and decide per contact.
- When any `DUPLICADO` contact is confirmed for import:
  - [`SupabaseService.bulkInsertCrmProspects()`](file:///c:/Users/marce/antigravity/JuJu%20-%20Delivery-crm/src/services/supabaseService.ts) deduplicates the batch by `telefone_normalizado` (keeping the latest row) and passes `ignoreDuplicates: false` so existing `crm_prospects` rows update cleanly without Postgres `ON CONFLICT` errors.
