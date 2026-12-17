import type { WebTownPage } from "@martly/shared/types"
import { ShopLayout } from "../shop-layout"
import { TownStoreCard } from "../town/store-card"
import { useSwitchStore } from "../store-picker"
import { AppBand } from "../bands"
import { Icon } from "../icons"

/** First visit to a town with several stores: the shopper picks one (cards come in random order), and opening it remembers it */
export function StoreChooser({ page }: { page: WebTownPage }) {
  const { town, stores } = page
  const { busy, status, locate } = useSwitchStore(() => {}, () => {})
  return (
    <ShopLayout store={null}>
      <section className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 sm:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-[44px] sm:leading-[1.1]">Shop from stores in {town.name}</h1>
            <p className="mt-3 text-base text-muted sm:text-lg">Local shops you already know, with their own prices. Pick one to start, and we'll remember it next time.</p>
          </div>
          <button onClick={locate} disabled={busy} className="flex h-12 items-center gap-2 rounded-full border-2 border-brand px-5 font-bold text-brand hover:bg-brand-tint disabled:opacity-60 max-sm:w-full max-sm:justify-center">
            <Icon name="locate" size={18} /> Use my location
          </button>
        </div>
        {status && (
          <p role="status" className={`mt-4 rounded-xl px-3 py-2 text-sm ${status.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-brand-tint text-brand-deep"}`}>{status.text}</p>
        )}
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => <TownStoreCard key={s.slug} town={town} store={s} />)}
        </div>
        <p className="mt-5 text-sm text-muted">Each store sets its own prices and delivers your order itself. You can switch store any time from the top of the page.</p>
      </section>
      <AppBand />
    </ShopLayout>
  )
}
