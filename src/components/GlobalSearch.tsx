import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Banknote, Mic, Receipt, Search, Store, User, Users, X } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import {
  loadSearchDirectory, resolveSearchPath, searchBills, searchDirectory,
  type SearchDirectory, type SearchKind, type SearchResult,
} from "@/lib/globalSearch"

/** The parts of the browser speech API used here; TypeScript has no built-in type for it. */
type VoiceRecognition = {
  lang: string
  interimResults: boolean
  onstart: () => void
  onend: () => void
  onerror: () => void
  onresult: (event: { results: { transcript: string }[][] }) => void
  start: () => void
}

const MAX_PER_GROUP = 6
const BILL_SEARCH_DELAY_MS = 300

const GROUPS: { kind: SearchKind; en: string; te: string; icon: typeof Store }[] = [
  { kind: "shop", en: "Shops", te: "దుకాణాలు", icon: Store },
  { kind: "buyer", en: "Buyers", te: "కొనుగోలుదారులు", icon: User },
  { kind: "worker", en: "Workers", te: "పనివారు", icon: Users },
  { kind: "purchase", en: "Purchase bills", te: "కొనుగోలు బిల్లులు", icon: Receipt },
  { kind: "sale", en: "Sales bills", te: "అమ్మకాల బిల్లులు", icon: Banknote },
]

export function GlobalSearch({ lang }: { lang: "en" | "te" }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [isOpen, setIsOpen] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [directory, setDirectory] = useState<SearchDirectory | null>(null)
  const [directoryFailed, setDirectoryFailed] = useState(false)
  const [bills, setBills] = useState<{ query: string; results: SearchResult[]; failed: boolean }>({ query: "", results: [], failed: false })
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const trimmed = query.trim()
  const text = (en: string, te: string) => (lang === "te" ? te : en)

  // Reload on each use, so that a shop or buyer added a moment ago is found.
  const refreshDirectory = async () => {
    try {
      setDirectory(await loadSearchDirectory())
      setDirectoryFailed(false)
    } catch (err) {
      console.error("Search could not load names:", err)
      setDirectoryFailed(true)
    }
  }

  useEffect(() => {
    if (!trimmed) return
    let cancelled = false
    const timer = setTimeout(async () => {
      let results: SearchResult[] = []
      let failed = false
      try {
        results = await searchBills(trimmed, lang)
      } catch (err) {
        console.error("Search could not load bills:", err)
        failed = true
      }
      if (!cancelled) setBills({ query: trimmed, results, failed })
    }, BILL_SEARCH_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [trimmed, lang])

  useEffect(() => {
    const closeOnOutsideClick = (e: PointerEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setIsOpen(false)
    }
    document.addEventListener("pointerdown", closeOnOutsideClick)
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick)
  }, [])

  const names = useMemo(
    () => (directory && trimmed ? searchDirectory(directory, trimmed, lang) : []),
    [directory, trimmed, lang]
  )
  const billsReady = bills.query === trimmed
  const all = billsReady ? [...names, ...bills.results] : names
  const groups = GROUPS
    .map(group => {
      const matches = all.filter(r => r.kind === group.kind)
      return { ...group, shown: matches.slice(0, MAX_PER_GROUP), hidden: Math.max(0, matches.length - MAX_PER_GROUP) }
    })
    .filter(group => group.shown.length > 0)
  const options = groups.flatMap(group => group.shown)

  const isLoading = (!directory && !directoryFailed) || !billsReady
  const hasFailed = directoryFailed || (billsReady && bills.failed)
  const showPanel = isOpen && trimmed !== ""
  // On phones the box is only a search button until it is used.
  const expanded = isOpen || isListening

  const changeQuery = (value: string) => {
    setQuery(value)
    setActiveIndex(0)
    setIsOpen(true)
  }

  const openResult = async (result: SearchResult) => {
    setIsOpen(false)
    setQuery("")
    inputRef.current?.blur()
    // The changing state tells Layout to reopen the page, even if it is already showing.
    navigate(await resolveSearchPath(result), { state: { searchId: crypto.randomUUID() } })
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Enter and arrows also confirm text in a Telugu keyboard's suggestion list.
    if (e.nativeEvent.isComposing) return
    if (e.key === "Escape") {
      setIsOpen(false)
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && options.length > 0) {
      e.preventDefault()
      setIsOpen(true)
      const step = e.key === "ArrowDown" ? 1 : -1
      setActiveIndex((activeIndex + step + options.length) % options.length)
    } else if (e.key === "Enter" && showPanel && options[activeIndex]) {
      e.preventDefault()
      openResult(options[activeIndex])
    }
  }

  const handleVoiceSearch = () => {
    const speechWindow = window as unknown as Record<string, (new () => VoiceRecognition) | undefined>
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.error(text("Voice search is not supported in your browser.", "మీ బ్రౌజర్ లో వాయిస్ సెర్చ్ సపోర్ట్ చేయదు."))
      return
    }

    const recognition = new SpeechRecognition()
    recognition.lang = lang === "te" ? "te-IN" : "en-IN"
    recognition.interimResults = false
    recognition.onstart = () => setIsListening(true)
    recognition.onend = () => setIsListening(false)
    recognition.onerror = () => {
      setIsListening(false)
      toast.error(text("Could not hear that. Please try again.", "వినిపించలేదు. దయచేసి మళ్ళీ ప్రయత్నించండి."))
    }
    recognition.onresult = event => {
      changeQuery(event.results[0][0].transcript)
      inputRef.current?.focus()
    }
    recognition.start()
  }

  return (
    // On phones the header leaves little room, so the box covers it while in use.
    <div
      ref={boxRef}
      className={cn(
        "max-w-2xl flex items-center min-w-0 bg-card md:flex-1 md:relative",
        expanded ? "max-md:absolute max-md:inset-x-2 max-md:z-10" : "relative max-md:w-11 max-md:shrink-0 max-md:ml-auto"
      )}
    >
      <Search className="w-5 h-5 absolute left-3 text-muted-foreground pointer-events-none" />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls="global-search-results"
        aria-autocomplete="list"
        aria-activedescendant={showPanel && options[activeIndex] ? `global-search-${activeIndex}` : undefined}
        autoComplete="off"
        placeholder={text("Search shops, bills, workers...", "వెతకండి...")}
        value={query}
        onChange={e => changeQuery(e.target.value)}
        onFocus={() => { setIsOpen(true); refreshDirectory() }}
        onKeyDown={handleKeyDown}
        className={cn(
          "w-full pl-10 pr-16 py-2 bg-muted/50 border rounded-full focus:outline-none focus:ring-2 focus:ring-primary/50 text-sm",
          !expanded && "max-md:h-11 max-md:px-0 max-md:text-transparent max-md:placeholder:text-transparent max-md:cursor-pointer"
        )}
      />
      {query && (
        <button
          type="button"
          onClick={() => { changeQuery(""); inputRef.current?.focus() }}
          aria-label={text("Clear search", "తొలగించు")}
          className={cn("absolute right-10 p-1.5 rounded-full text-muted-foreground hover:bg-muted", !expanded && "max-md:hidden")}
        >
          <X className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        onClick={handleVoiceSearch}
        aria-label={text("Search by voice", "వాయిస్ ద్వారా వెతకండి")}
        className={cn(
          "absolute right-3 p-1.5 rounded-full",
          isListening ? "bg-red-100 text-red-600 animate-pulse" : "text-muted-foreground hover:bg-muted",
          !expanded && "max-md:hidden"
        )}
      >
        <Mic className="w-4 h-4" />
      </button>

      {showPanel && (
        <div className="fixed left-2 right-2 top-16 md:absolute md:left-0 md:right-0 md:top-full md:mt-2 z-40 bg-card border rounded-lg shadow-lg max-h-[70vh] overflow-y-auto py-2">
          <div id="global-search-results" role="listbox" aria-label={text("Search results", "ఫలితాలు")}>
            {groups.map(group => (
              <div key={group.kind} role="group" aria-label={text(group.en, group.te)}>
                <div className="px-4 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{text(group.en, group.te)}</div>
                {group.shown.map(result => {
                  const index = options.indexOf(result)
                  return (
                    <div
                      key={result.id}
                      id={`global-search-${index}`}
                      role="option"
                      aria-selected={index === activeIndex}
                      ref={el => { if (index === activeIndex) el?.scrollIntoView({ block: "nearest" }) }}
                      onClick={() => openResult(result)}
                      onMouseMove={() => { if (index !== activeIndex) setActiveIndex(index) }}
                      className={cn("flex items-center gap-3 px-4 py-2 cursor-pointer", index === activeIndex && "bg-muted")}
                    >
                      <group.icon className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{result.title}</div>
                        {result.detail && <div className="text-xs text-muted-foreground truncate">{result.detail}</div>}
                      </div>
                    </div>
                  )
                })}
                {group.hidden > 0 && (
                  <div className="px-4 py-1 text-xs text-muted-foreground">
                    {text(`${group.hidden} more. Type more to narrow down.`, `మరో ${group.hidden} ఉన్నాయి. ఇంకొంచెం టైప్ చేయండి.`)}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div role="status" className="px-4 text-sm text-muted-foreground">
            {hasFailed ? (
              <p className="py-2 text-red-600">{text("Some records could not be loaded. Check your internet and try again.", "కొన్ని వివరాలు లోడ్ కాలేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.")}</p>
            ) : options.length === 0 && (
              <p className="py-2">{isLoading ? text("Searching...", "వెతుకుతోంది...") : text(`Nothing found for "${trimmed}"`, `"${trimmed}" కోసం ఏమీ దొరకలేదు`)}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
