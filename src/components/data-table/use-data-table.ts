"use client"

import { useTable, type ColumnDef, type RowData, type SortingState } from "@tanstack/react-table"
import { features, type DataTableColumnMeta, type Features } from "./features"

type Options<TData extends RowData> = {
  data: TData[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<Features, TData, any>[]
  initialSorting?: SortingState
  pageSize?: number
  /** Columns excluded from the global (client-side) search. */
  nonSearchable?: string[]
  getRowId?: (row: TData) => string
}

/**
 * Thin wrapper over `useTable` that wires the shared feature set
 * (sorting, global + column filters, facets, pagination).
 * Pass a module-level `columns` array — v9 requires stable inputs.
 */
export function useDataTable<TData extends RowData>({
  data,
  columns,
  initialSorting = [],
  pageSize = 20,
  nonSearchable = [],
  getRowId,
}: Options<TData>) {
  return useTable({
    features,
    data,
    columns,
    getRowId,
    initialState: {
      sorting: initialSorting,
      pagination: { pageIndex: 0, pageSize },
    },
    globalFilterFn: "includesString",
    // Text columns only: numeric columns (amounts, qty) are filtered via column filters.
    getColumnCanGlobalFilter: (column) =>
      column.id !== "actions" &&
      !(column.columnDef.meta as DataTableColumnMeta | undefined)?.numeric &&
      !nonSearchable.includes(column.id),
  })
}

export type DataTableInstance<TData extends RowData> = ReturnType<typeof useDataTable<TData>>
