import type { WebTownPage } from "@martly/shared/types"
import { ShopLayout, useTowns } from "../shop-layout"
import { TownStoreCard } from "../town/store-card"
import { useSwitchStore } from "../store-picker"
import { AppBand } from "../bands"
import { Backdrop } from "../hero"
import { PhoneFrame } from "../phone-frame"
import { Icon, Smile, type IconName } from "../icons"

const PERKS: { icon: IconName; text: string }[] = [
  { icon: "tag", text: "The store's own prices and offers" },
  { icon: "bike", text: "Delivered by the store, or ready for pickup" },
  { icon: "language", text: "In Tamil or English, say your list aloud" },
  { icon: "wallet", text: "Pay by UPI, card or cash" },
]

function ChooserHero({ townName }: { townName: string }) {
  return (
    <section className="relative isolate overflow-hidden bg-brand-ink text-white">
      <Backdrop />
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 pb-14 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:pb-16">
        <div>
          <p className="mb-5 text-sm font-extrabold uppercase tracking-[0.12em] text-amber">Martly in {townName}</p>
          <h1 className="text-[34px] font-extrabold leading-[1.06] tracking-[-0.03em] sm:text-6xl">
            Your local stores,
            <br />
            now{" "}
            <span className="relative inline-block text-brand-mint">
              on your phone.
              <Smile className="absolute -bottom-3 left-[2%] h-5 w-[92%]" />
            </span>
          </h1>
          <p className="mt-9 max-w-lg text-lg leading-relaxed text-teal-100 sm:text-xl">
            Order from the shelves of {townName}'s own shops. The store packs your order and brings it home.
          </p>
          <ul className="mt-7 grid gap-3 sm:grid-cols-2">
            {PERKS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-[15px] font-semibold text-teal-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-mint"><Icon name={p.icon} size={18} /></span>
                {p.text}
              </li>
            ))}
          </ul>
          <div className="mt-9 flex flex-wrap gap-3">
            <a href="#stores" className="inline-flex h-[52px] items-center gap-2 rounded-[14px] bg-amber px-7 text-base font-extrabold text-amber-ink hover:bg-amber-300">
              Pick your store <Icon name="arrow" size={18} className="rotate-90" />
            </a>
            <a href="/app" className="inline-flex h-[52px] items-center rounded-[14px] px-5 text-base font-extrabold text-white ring-1 ring-white/25 hover:bg-white/10">
              Get the app
            </a>
          </div>
        </div>
        <div className="relative mx-auto hidden h-[540px] w-full max-w-[480px] lg:block">
          <PhoneFrame src="/screenshots/owners/shop-speak-list.webp" alt="Saying a shopping list in the Martly app" className="absolute left-0 top-16 w-[200px] -rotate-6 opacity-90" />
          <PhoneFrame src="/screenshots/owners/shop-tamil.webp" alt="The Martly app in Tamil" className="absolute right-0 top-16 w-[200px] rotate-6 opacity-90" />
          <div className="phone-float absolute inset-x-0 top-0 flex justify-center">
            <PhoneFrame src="/screenshots/owners/shop-home.webp" alt="A store's Home in the Martly app" className="w-[240px]" eager />
          </div>
        </div>
      </div>
    </section>
  )
}

/** First visit to a town with several stores: what Martly is, then the town's stores (in random order) to pick from;
 *  opening one remembers it */
export function StoreChooser({ page }: { page: WebTownPage }) {
  const { town, stores } = page
  const { busy, status, locate, pickupOnly, proceed } = useSwitchStore(() => {}, () => {}, { locationOff: "Location is off. Pick a store below.", holdPickupOnly: true })
  const otherTowns = useTowns().filter((t) => t.slug !== town.slug)
  return (
    <ShopLayout store={null} search={false}>
      <ChooserHero townName={town.name} />
      <section id="stores" aria-labelledby="stores-title" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-12 sm:px-6 sm:pt-14">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-2xl">
            <h2 id="stores-title" className="text-3xl font-extrabold tracking-tight sm:text-[36px]">Pick a store in {town.name}</h2>
            <p className="mt-2 text-base text-muted sm:text-lg">Each shop lists its own shelves and prices. We'll remember the one you pick.</p>
          </div>
          <button onClick={locate} disabled={busy} className="flex h-12 items-center gap-2 rounded-full border-2 border-brand px-5 font-bold text-brand hover:bg-brand-tint disabled:opacity-60 max-sm:w-full max-sm:justify-center">
            <Icon name="locate" size={18} /> Use my location
          </button>
        </div>
        {status && (
          <p role="status" className={`mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2 text-sm ${status.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-brand-tint text-brand-deep"}`}>
            {status.text}
            {pickupOnly && <button onClick={proceed} className="h-11 font-bold underline underline-offset-2">Continue to {pickupOnly}</button>}
          </p>
        )}
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => <TownStoreCard key={s.slug} town={town} store={s} />)}
        </div>
        <p className="mt-5 text-sm text-muted">You can switch store any time from the top of the page.</p>
        {otherTowns.length > 0 && (
          <p className="mt-2 text-sm text-muted">
            Not in {town.name}? See stores in{" "}
            {otherTowns.map((t, i) => (
              <span key={t.slug}>{i > 0 && ", "}<a href={`/${t.slug}`} className="font-semibold text-brand hover:text-brand-deep">{t.name}</a></span>
            ))}
          </p>
        )}
      </section>
      <AppBand />
    </ShopLayout>
  )
}
