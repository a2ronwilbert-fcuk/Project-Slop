import {
  columnFacetingFeature,
  columnFilteringFeature,
  constructFilterFn,
  createColumnHelper,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  filterFn_inNumberRange,
  globalFilteringFeature,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  sortFn_datetime,
  sortFn_text,
  tableFeatures,
  type RowData,
} from "@tanstack/react-table"

/** Column meta understood by the DataTable renderer. */
export type DataTableColumnMeta = {
  /** Header label used in filters / column menus. */
  label?: string
  /** Right-aligns the column and applies `tabular-nums` (amounts, quantities). */
  numeric?: boolean
  /** Monospaced + tabular figures (SKU codes, document numbers). */
  mono?: boolean
  /** Extra classes for the <td>. */
  className?: string
}

/**
 * Multi-select filter: keeps rows whose value is one of the selected options.
 * Used by the faceted filter popovers.
 */
const oneOf = constructFilterFn({
  filter: (dataValue: unknown, filterValue: unknown) =>
    Array.isArray(filterValue) && filterValue.includes(String(dataValue)),
  autoRemove: (v: unknown) => !Array.isArray(v) || v.length === 0,
})

/**
 * One shared, module-level feature registry for every table in the app
 * (stable reference — required by v9).
 */
export const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  filterFns: {
    includesString: filterFn_includesString,
    inNumberRange: filterFn_inNumberRange,
    oneOf,
  },
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    text: sortFn_text,
    basic: sortFn_basic,
    datetime: sortFn_datetime,
  },
  columnFacetingFeature,
  facetedRowModel: createFacetedRowModel(),
  facetedUniqueValues: createFacetedUniqueValues(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: metaHelper<DataTableColumnMeta>(),
})

export type Features = typeof features

export function columnHelper<TData extends RowData>() {
  return createColumnHelper<Features, TData>()
}
