"use client"

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import type { RowData } from "@tanstack/react-table"
import { Check, Loader2, PlusCircle, Search, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import type { DataTableInstance } from "./use-data-table"

export type FacetFilter = {
  columnId: string
  title: string
  /** Fixed options; otherwise derived from faceted unique values. */
  options?: { label: string; value: string }[]
}

type SearchConfig =
  | { mode: "client"; placeholder?: string }
  /** Writes the query to `?{param}=` so the Server Component re-fetches with it. */
  | { mode: "server"; placeholder?: string; param?: string }

type ToolbarProps<TData extends RowData> = {
  table: DataTableInstance<TData>
  search?: SearchConfig
  filters?: FacetFilter[]
  children?: ReactNode
}

export function DataTableToolbar<TData extends RowData>({
  table,
  search = { mode: "client" },
  filters = [],
  children,
}: ToolbarProps<TData>) {
  const isFiltered =
    table.state.columnFilters.length > 0 || Boolean(table.state.globalFilter)

  return (
    <div className="flex flex-wrap items-center gap-2">
      {search.mode === "client" ? (
        <SearchInput
          value={String(table.state.globalFilter ?? "")}
          onChange={(v) => table.setGlobalFilter(v)}
          placeholder={search.placeholder}
        />
      ) : (
        <ServerSearchInput param={search.param ?? "q"} placeholder={search.placeholder} />
      )}

      {filters.map((f) =>
        table.getColumn(f.columnId) ? (
          <FacetedFilter key={f.columnId} table={table} filter={f} />
        ) : null
      )}

      {isFiltered && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            table.resetColumnFilters()
            table.setGlobalFilter("")
          }}
        >
          Reset
          <X />
        </Button>
      )}

      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  )
}

function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  pending,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  pending?: boolean
}) {
  return (
    <div className="relative w-full sm:w-64">
      {pending ? (
        <Loader2 className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
      ) : (
        <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
      )}
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8 pl-8"
      />
    </div>
  )
}

function ServerSearchInput({ param, placeholder }: { param: string; placeholder?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [value, setValue] = useState(searchParams.get(param) ?? "")
  const [pending, startTransition] = useTransition()
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  function onChange(next: string) {
    setValue(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const sp = new URLSearchParams(searchParams.toString())
      if (next.trim()) sp.set(param, next.trim())
      else sp.delete(param)
      const qs = sp.toString()
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }))
    }, 300)
  }

  return <SearchInput value={value} onChange={onChange} placeholder={placeholder} pending={pending} />
}

function FacetedFilter<TData extends RowData>({
  table,
  filter,
}: {
  table: DataTableInstance<TData>
  filter: FacetFilter
}) {
  const column = table.getColumn(filter.columnId)!
  const facets = column.getFacetedUniqueValues()
  const selected = new Set((column.getFilterValue() as string[] | undefined) ?? [])
  const options =
    filter.options ??
    [...facets.keys()]
      .filter((v) => v != null && v !== "")
      .map((v) => ({ label: String(v), value: String(v) }))
      .sort((a, b) => a.label.localeCompare(b.label))

  function toggle(value: string) {
    const next = new Set(selected)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    column.setFilterValue(next.size ? [...next] : undefined)
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 border-dashed">
          <PlusCircle />
          {filter.title}
          {selected.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              {selected.size > 2 ? (
                <Badge variant="secondary" className="rounded-sm px-1 font-normal">
                  {selected.size} selected
                </Badge>
              ) : (
                options
                  .filter((o) => selected.has(o.value))
                  .map((o) => (
                    <Badge key={o.value} variant="secondary" className="rounded-sm px-1 font-normal">
                      {o.label}
                    </Badge>
                  ))
              )}
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-0" align="start">
        <Command>
          <CommandInput placeholder={filter.title} />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => {
                const isSelected = selected.has(o.value)
                return (
                  <CommandItem key={o.value} onSelect={() => toggle(o.value)}>
                    <div
                      className={cn(
                        "flex size-4 items-center justify-center rounded-[4px] border",
                        isSelected ? "border-primary bg-primary text-primary-foreground" : "opacity-60"
                      )}
                    >
                      {isSelected && <Check className="size-3 text-primary-foreground" />}
                    </div>
                    <span className="truncate">{o.label}</span>
                    <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
                      {facets.get(o.value) ?? 0}
                    </span>
                  </CommandItem>
                )
              })}
            </CommandGroup>
            {selected.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => column.setFilterValue(undefined)}
                    className="justify-center text-center"
                  >
                    Clear filters
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
