import { shopTypes } from "@/lib/business"
import { useEffect, useState, useRef } from "react"
import { supabase } from "@/lib/supabase"
import type { Shop } from "@/types/database"
import { toast } from "sonner"
import { useSearchParams, useOutletContext } from "react-router-dom"
import { generateCombinedPDF, buildCombinedBill, buildCurrentSession } from "@/lib/pdfUtils"
import { Printer, Download, Share2, Save, StoreIcon, CheckCircle2, Search, Mic } from "lucide-react"
import { WhatsAppBill } from "@/components/WhatsAppBill"
import { shareBillOnPhone, sendsInOneTap, type BillToSend } from "@/lib/shareBill"
import { t } from "@/lib/i18n"
import { getItemUnit, toLocalDateString } from "@/lib/utils"
import { NOT_DELETED_SHOP } from "@/lib/shops"

const WINE_FIXED_ITEMS = ["Beer", "L.C.'s", "Full's", "Atta", "Plastic", "Nibe Box", "Beer Box"]
const IRON_FIXED_ITEMS = ["Glass", "Beer"]
const LOCAL_FIXED_ITEMS = [
  "Beer",
  "L.C.'s",
  "Full's",
  "Glass",
  "Atta",
  "Books",
  "Plastic",
  "Water Bottles",
  "Nibe Box",
  "Beer Box",
  "Plastic Cover"
]

type ShopTab = "Wine" | "Akividu Wine" | "Iron" | "Local Shop"

type LineItem = { name: string, quantity: number, rate: number, total: number }

const emptyItemsFor = (tab: ShopTab): LineItem[] => {
  const names = tab === "Iron" ? IRON_FIXED_ITEMS : tab === "Local Shop" ? LOCAL_FIXED_ITEMS : WINE_FIXED_ITEMS
  return names.map(name => ({ name, quantity: 0, rate: 0, total: 0 }))
}

const formatInr = (value: number) => new Intl.NumberFormat('en-IN').format(value)

const getItemName = (name: string, lang: 'en' | 'te') => {
  if (lang === 'te') {
    if (name === "Beer") return "బీర్"
    if (name === "L.C.'s") return "ఎల్.సి.లు"
    if (name === "Full's") return "ఫుల్స్"
    if (name === "Atta") return "అట్ట"
    if (name === "Plastic") return "ప్లాస్టిక్"
    if (name === "Nibe Box") return "నిబ్ బాక్స్"
    if (name === "Beer Box") return "బీర్ బాక్స్"
    if (name === "Glass") return "గ్లాస్"
    if (name === "Books") return "బుక్స్"
    if (name === "Water Bottles") return "వాటర్ బాటిల్స్"
    if (name === "Plastic Cover") return "ప్లాస్టిక్ కవర్"
  }
  return name
}

export function Purchasing() {
  const { lang } = useOutletContext<{ lang: "en" | "te" }>()
  const [searchParams] = useSearchParams()
  const initialShopId = searchParams.get('shopId')

  const [activeTab, setActiveTab] = useState<ShopTab>("Wine")
  const [shops, setShops] = useState<Shop[]>([])
  const [selectedShopId, setSelectedShopId] = useState<string>("")
  const [search, setSearch] = useState("")
  const [isListening, setIsListening] = useState(false)

  const handleVoiceSearch = () => {
    // @ts-ignore
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      toast.error(lang === 'te' ? "మీ బ్రౌజర్ లో వాయిస్ సెర్చ్ సపోర్ట్ చేయదు." : "Voice search is not supported in your browser.")
      return
    }
    
    const recognition = new SpeechRecognition()
    recognition.lang = lang === "te" ? "te-IN" : "en-IN"
    recognition.interimResults = false
    
    recognition.onstart = () => setIsListening(true)
    recognition.onend = () => setIsListening(false)
    
    recognition.onerror = (e: any) => {
      console.error(e)
      setIsListening(false)
      toast.error(lang === 'te' ? "వాయిస్ సెర్చ్ లో లోపం సంభవించింది" : "Error occurred in voice recognition")
    }
    
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript
      setSearch(transcript)
    }
    
    recognition.start()
  }
  
  const [date, setDate] = useState(toLocalDateString())
  const [items, setItems] = useState<LineItem[]>([])
  const [previousBalance, setPreviousBalance] = useState(0)
  const [advance, setAdvance] = useState(0)
  const [remarks, setRemarks] = useState("")
  const [showBeerRow, setShowBeerRow] = useState(false)

  const [whatsAppBill, setWhatsAppBill] = useState<BillToSend | null>(null)
  const sendOnWhatsApp = (bill: BillToSend) => {
    if (sendsInOneTap()) void shareBillOnPhone(bill, lang)
    else setWhatsAppBill(bill)
  }
  const [savedBillId, setSavedBillId] = useState<string | null>(null)
  const [currentSessionId, setCurrentSessionId] = useState<string>(crypto.randomUUID())

  const shopSelectRef = useRef<HTMLSelectElement>(null)
  const prevShopIdRef = useRef<string>("")
  /** The shop from the page link that was already chosen, so it is chosen only once */
  const openedShopIdRef = useRef<string | null>(null)

  useEffect(() => {
    loadShops()
  }, [])

  useEffect(() => {
    setItems(emptyItemsFor(activeTab))
    setSelectedShopId("")
    setSavedBillId(null)
    setCurrentSessionId(crypto.randomUUID())
    setShowBeerRow(false)
  }, [activeTab])

  useEffect(() => {
    if (!initialShopId || openedShopIdRef.current === initialShopId) return
    const shop = shops.find(s => s.id === initialShopId)
    if (!shop) return
    if (shop.type !== activeTab) {
      // Changing the tab clears the chosen shop, so choose it once the tab has changed.
      if (["Wine", "Akividu Wine", "Iron", "Local Shop"].includes(shop.type)) setActiveTab(shop.type as ShopTab)
      return
    }
    openedShopIdRef.current = initialShopId
    setSelectedShopId(shop.id)
  }, [initialShopId, shops, activeTab])

  useEffect(() => {
    if (selectedShopId) {
      const shop = shops.find(s => s.id === selectedShopId) || null
      
      if (shop && selectedShopId !== prevShopIdRef.current) {
        setItems(prevItems => prevItems.map(item => {
          const shopRates = shop.shop_rates as Record<string, number> || {}
          const defaultRate = shopRates[item.name] || 0
          return {
            ...item,
            rate: defaultRate,
            total: Number((item.quantity * defaultRate).toFixed(2))
          }
        }))
        prevShopIdRef.current = selectedShopId
      }
    } else {
      prevShopIdRef.current = ""
    }
  }, [selectedShopId, shops])

  const loadShops = async () => {
    const { data } = await supabase.from('shops').select('*').or(NOT_DELETED_SHOP).order('name')
    if (data) setShops(data)
  }

  const updateItem = (index: number, field: keyof LineItem, value: number) => {
    setItems(prev => {
      const newItems = [...prev]
      newItems[index] = { ...newItems[index], [field]: value }
      if (field === 'quantity' || field === 'rate') {
        newItems[index].total = Number((newItems[index].quantity * newItems[index].rate).toFixed(2))
      }
      return newItems
    })
  }

  const subTotal = items.reduce((sum, item) => {
    if (activeTab === 'Iron' && item.name === 'Beer' && !showBeerRow) {
      return sum
    }
    return sum + item.total
  }, 0)
  const grandTotal = subTotal + previousBalance - advance

  const handleSaveBill = async () => {
    if (!selectedShopId) return toast.error("Please select a shop")
    
    const validItems = items.filter(i => {
      if (activeTab === 'Iron' && i.name === 'Beer' && !showBeerRow) {
        return false
      }
      return i.quantity > 0
    })

    if (validItems.length === 0) return toast.error("Please enter quantity for at least one item")

    try {
      const { data: purchaseData, error: purchaseError } = await supabase
        .from('purchases')
        .insert([{
          shop_id: selectedShopId,
          date,
          previous_balance: previousBalance,
          advance,
          grand_total: grandTotal,
          payment_status: 'Pending',
          remarks,
          session_id: currentSessionId,
          session_partial_payment: 0,
          payment_history: []
        }])
        .select()
        .single()

      if (purchaseError) throw purchaseError

      const { data: mats } = await supabase.from('materials').select('id, name, name_te')
      
      const selectedShopObj = shops.find(s => s.id === selectedShopId)
      const purchaseItems = validItems.map(item => {
        const mat = mats?.find(m => m.name.toLowerCase() === item.name.toLowerCase())
        return {
          purchase_id: purchaseData.id,
          material_id: mat?.id || null,
          item_name: item.name,
          quantity: item.quantity,
          unit: getItemUnit(item.name, 'purchasing', selectedShopObj),
          rate: item.rate,
          total: item.total
        }
      })

      const { error: itemsError } = await supabase.from('purchase_items').insert(purchaseItems)
      if (itemsError) throw itemsError

      // ── Auto-update shop_rates for the selected shop ──────────────────────────
      // Build updated rates object from ALL current items (not just validItems),
      // so that manually-zeroed items still get their rate saved if the user changed it.
      const currentShop = shops.find(s => s.id === selectedShopId)
      if (currentShop) {
        const existingRates: Record<string, number> = (currentShop.shop_rates as Record<string, number>) || {}
        // Merge: only update rates for items that appear in this bill's active item list.
        const updatedRates: Record<string, number> = { ...existingRates }
        items.forEach(item => {
          // Skip Beer in Iron tab if not shown
          if (activeTab === 'Iron' && item.name === 'Beer' && !showBeerRow) return
          // Only update if the user actually set a rate (rate > 0 or rate was explicitly changed)
          if (item.rate !== undefined && item.rate !== null) {
            updatedRates[item.name] = item.rate
          }
        })

        const { error: rateUpdateError } = await supabase
          .from('shops')
          .update({ shop_rates: updatedRates })
          .eq('id', selectedShopId)

        if (rateUpdateError) {
          // Non-fatal: bill was saved, just log the rate update failure
          console.warn('Rate update failed (bill was saved):', rateUpdateError.message)
          toast.warning('Bill saved, but rate update to Shop Details failed: ' + rateUpdateError.message)
        } else {
          // Refresh local shops state so next shop selection loads the new rates
          setShops(prev => prev.map(s =>
            s.id === selectedShopId ? { ...s, shop_rates: updatedRates } : s
          ))
        }
      }
      // ─────────────────────────────────────────────────────────────────────────

      toast.success(t("billSaved", lang))
      setSavedBillId(purchaseData.id)
    } catch (err: any) {
      toast.error(err.message || "Error saving bill")
    }
  }

  const resetFormForAnotherBill = () => {
    setPreviousBalance(0)
    setAdvance(0)
    setRemarks("")
    setSavedBillId(null)
    setShowBeerRow(false)
    
    // Reset quantities to 0, keep edited rates
    setItems(prevItems => prevItems.map(item => ({
      ...item,
      quantity: 0,
      total: 0
    })))
  }

  const handlePdfAction = async (action: 'download' | 'print') => {
    if (!selectedShopId) return
    const session = await buildCurrentSession(currentSessionId)
    if (session) {
      await generateCombinedPDF(session, action, lang)
    }
  }

  const handleWhatsAppAction = () => {
    if (!selectedShopId) return
    sendOnWhatsApp({
      shop: shops.find(s => s.id === selectedShopId),
      load: async () => {
        const session = await buildCurrentSession(currentSessionId)
        return session ? buildCombinedBill(session, lang) : undefined
      }
    })
  }

  const resetFormForAnotherShopBill = () => {
    setSelectedShopId("")
    setPreviousBalance(0)
    setAdvance(0)
    setRemarks("")
    setSavedBillId(null)
    setCurrentSessionId(crypto.randomUUID())
    setShowBeerRow(false)
    setItems(emptyItemsFor(activeTab))
    setTimeout(() => {
      shopSelectRef.current?.focus()
    }, 100)
  }

    const filteredShops = shops.filter(s => {
      const matchesTab = s.type === activeTab
      const q = search.toLowerCase()
      const matchesSearch = !search || 
        (s.name && s.name.toLowerCase().includes(q)) ||
        (s.name_te && s.name_te.toLowerCase().includes(q)) ||
        (s.contact_person && s.contact_person.toLowerCase().includes(q)) ||
        (s.contact_person_te && s.contact_person_te.toLowerCase().includes(q)) ||
        (s.mobile && s.mobile.includes(q)) ||
        (s.landmark && s.landmark.toLowerCase().includes(q)) ||
        (s.landmark_te && s.landmark_te.toLowerCase().includes(q));
      return matchesTab && matchesSearch
    })

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">{t("purchasing", lang)}</h1>
      </div>

      <div className="grid grid-cols-2 sm:flex border-b sm:overflow-x-auto">
        {shopTypes().map((tab) => (
          <button
            key={tab}
            onClick={() => { setActiveTab(tab as any); setSearch(""); }}
            className={`px-2 sm:px-6 py-3 font-medium text-sm sm:whitespace-nowrap transition-colors ${
              activeTab === tab 
                ? 'border-b-2 border-primary text-primary' 
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === "Wine" 
              ? (lang === 'te' ? "వైన్ దుకాణాలు" : "Wine Shops") 
              : tab === "Iron" 
              ? (lang === 'te' ? "ఐరన్ దుకాణాలు" : "Iron Shops") 
              : tab === "Akividu Wine"
              ? (lang === 'te' ? "ఆకివీడు వైన్ దుకాణాలు" : "Akividu Wine Shops")
              : (lang === 'te' ? "లోకల్ దుకాణాలు" : "Local Shops")}
          </button>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input 
          type="text" 
          placeholder={lang === 'te' ? "దుకాణాలు, చిరునామా, మొబైల్ ద్వారా వెతకండి..." : "Search by name, contact, mobile, landmark..."} 
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="w-full pl-10 pr-10 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
        <button 
          type="button"
          onClick={handleVoiceSearch}
          className={`absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-muted transition-colors ${isListening ? 'text-red-500 animate-pulse' : 'text-muted-foreground'}`}
        >
          <Mic className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Bill Details */}
        <div className="bg-card p-4 md:p-6 rounded-xl border shadow-sm lg:col-span-2 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Select Shop *</label>
              <select 
              ref={shopSelectRef}
              className="w-full border p-2.5 rounded-lg font-medium outline-none focus:ring-2 focus:ring-primary/50 text-[15px]" 
              value={selectedShopId} 
              onChange={e => setSelectedShopId(e.target.value)}
            >
              <option value="">-- {lang === 'te' ? "దుకాణాన్ని ఎంచుకోండి" : "Select Shop"} --</option>
              {filteredShops.map(shop => (
                <option key={shop.id} value={shop.id}>
                  {lang === 'te' && shop.name_te ? shop.name_te : shop.name}
                </option>
              ))}
            </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Date *</label>
              <input 
                type="date" className="w-full border p-2 rounded" 
                value={date} onChange={e => setDate(e.target.value)}
                disabled={!!savedBillId}
              />
            </div>
          </div>

          <div className="overflow-x-auto mt-6">
              <table className="phone-cards w-full text-sm text-left">
                <thead className="bg-muted text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">{t("name", lang)}</th>
                    <th className="px-4 py-3 text-center">{t("quantity", lang)}</th>
                    <th className="px-4 py-3 text-right">{t("rate", lang)}</th>
                    <th className="px-4 py-3 text-right">{t("amount", lang)}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items
                    .filter(item => {
                      if (activeTab === 'Iron' && item.name === 'Beer' && !showBeerRow) {
                        return false
                      }
                      return true
                    })
                    .map((item) => {
                      const originalIndex = items.findIndex(i => i.name === item.name)
                      return (
                        <tr key={item.name} className="hover:bg-muted/30">
                          <td data-cell="title" className="px-4 py-3.5 font-bold text-slate-800">
                            <div className="flex items-center gap-2">
                              <span>{getItemName(item.name, lang)}</span>
                              {activeTab === 'Iron' && item.name === 'Beer' && !savedBillId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowBeerRow(false)
                                    updateItem(originalIndex, 'quantity', 0)
                                    updateItem(originalIndex, 'rate', 0)
                                  }}
                                  className="text-red-500 hover:text-red-700 font-bold ml-2 text-sm bg-red-50 hover:bg-red-100 rounded-full w-5 h-5 flex items-center justify-center border border-red-200 transition-colors"
                                  title="Remove"
                                >
                                  ×
                                </button>
                              )}
                            </div>
                          </td>
                          <td data-wide data-label={t("quantity", lang)} className="px-3 py-2">
                            <div className="flex items-center gap-1.5">
                              <input 
                                type="number" 
                                className="w-full border p-2 rounded text-sm bg-background font-medium focus:outline-none focus:ring-2 focus:ring-primary/50" 
                                value={item.quantity || ""} 
                                onChange={e => updateItem(originalIndex, 'quantity', Number(e.target.value))} 
                                disabled={!!savedBillId} 
                                placeholder="0" 
                              />
                              <span className="text-xs font-semibold text-muted-foreground bg-muted px-2 py-1 rounded shrink-0 border">
                                {getItemUnit(item.name, 'purchasing', shops.find(s => s.id === selectedShopId))}
                              </span>
                            </div>
                          </td>
                          <td data-label={t("rate", lang)} className="px-3 py-2">
                            <input 
                              type="number" 
                              className={`w-full border p-2 rounded text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-400/60 ${
                                savedBillId 
                                  ? 'bg-muted/50 cursor-not-allowed text-muted-foreground' 
                                  : 'bg-amber-50 border-amber-200 text-amber-900 hover:border-amber-400'
                              }`}
                              value={item.rate !== undefined && item.rate !== null ? item.rate : ""} 
                              onChange={e => updateItem(originalIndex, 'rate', Number(e.target.value))}
                              disabled={!!savedBillId}
                              placeholder="0.00"
                              title={savedBillId ? '' : 'Rate is editable — changes save automatically to Shop Details on bill save'}
                            />
                          </td>
                          <td data-cell="side" className="px-3 py-2 text-right font-medium">₹{formatInr(item.total)}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>

            {activeTab === 'Iron' && !showBeerRow && !savedBillId && (
              <div className="mt-4 flex justify-start">
                <button
                  type="button"
                  onClick={() => setShowBeerRow(true)}
                  className="bg-purple-100 hover:bg-purple-200 text-purple-700 px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center shadow-sm"
                >
                  + Add Beer
                </button>
              </div>
            )}

          <div className="grid grid-cols-2 gap-4 mt-6 pt-4 border-t">
          </div>
        </div>

        {/* Action Sidebar */}
        <div className="space-y-6">
          <div className="bg-card border rounded-xl p-5 shadow-sm space-y-4">
            <h2 className="text-[17px] font-bold border-b pb-2">{t("paymentSummary", lang)}</h2>
            <div className="space-y-3.5 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground font-medium">{t("total", lang)}</span>
                <span className="font-semibold text-slate-800">₹{formatInr(subTotal)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground font-medium">{t("previousBalance", lang)}</span>
                <input 
                  type="number" 
                  className="w-24 border p-1 rounded text-right font-medium" 
                  value={previousBalance || ''} 
                  onChange={e => setPreviousBalance(Number(e.target.value))} 
                />
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground font-medium">{t("advance", lang)}</span>
                <input 
                  type="number" 
                  className="w-24 border p-1 rounded text-right font-medium" 
                  value={advance || ''} 
                  onChange={e => setAdvance(Number(e.target.value))} 
                />
              </div>
              <div className="flex justify-between items-center pt-3 border-t">
                <span className="font-bold text-slate-900">{t("grandTotal", lang)}</span>
                <span className="font-bold text-primary text-[17px]">₹{formatInr(grandTotal)}</span>
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1.5">{t("remarks", lang)}</label>
                <textarea 
                  className="w-full border p-2 rounded text-xs" 
                  rows={2} 
                  value={remarks} 
                  onChange={e => setRemarks(e.target.value)} 
                />
              </div>
            </div>
            
            <div className="pt-4 space-y-2">
              {!savedBillId ? (
                <button 
                  onClick={handleSaveBill}
                  className="w-full bg-primary text-primary-foreground py-2.5 rounded-lg font-medium flex justify-center items-center hover:bg-primary/90 shadow-sm transition-colors"
                >
                  <Save className="w-4 h-4 mr-2" /> {t("saveBill", lang)}
                </button>
              ) : (
                <div className="space-y-2">
                  <div className="bg-green-50 text-green-700 p-3 rounded-lg flex items-center mb-3">
                    <CheckCircle2 className="w-5 h-5 mr-2 shrink-0" />
                    <span className="text-xs font-medium">{t("billSaved", lang)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => handlePdfAction('download')} className="bg-slate-100 text-slate-700 py-2 rounded-md text-xs font-semibold flex justify-center items-center hover:bg-slate-200">
                      <Download className="w-3.5 h-3.5 mr-1" /> PDF
                    </button>
                    <button onClick={() => handlePdfAction('print')} className="bg-slate-100 text-slate-700 py-2 rounded-md text-xs font-semibold flex justify-center items-center hover:bg-slate-200">
                      <Printer className="w-3.5 h-3.5 mr-1" /> {t("print", lang)}
                    </button>
                  </div>
                  <button onClick={handleWhatsAppAction} className="w-full bg-green-50 text-green-700 py-2 rounded-md text-xs font-semibold flex justify-center items-center hover:bg-green-100">
                    <Share2 className="w-3.5 h-3.5 mr-1" /> WhatsApp
                  </button>
                  
                  <div className="border-t pt-3 mt-3">
                    <button onClick={resetFormForAnotherBill} className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-medium flex justify-center items-center hover:bg-blue-700 mb-2">
                      <Save className="w-4 h-4 mr-2" /> {t("anotherBill", lang)}
                    </button>
                    <button onClick={resetFormForAnotherShopBill} className="w-full border border-blue-600 text-blue-600 py-2.5 rounded-lg font-medium flex justify-center items-center hover:bg-blue-50">
                      <StoreIcon className="w-4 h-4 mr-2" /> {t("anotherShopBill", lang)}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {whatsAppBill && (
        <WhatsAppBill
          {...whatsAppBill}
          lang={lang}
          onClose={() => setWhatsAppBill(null)}
          onNumberSaved={(shopId, whatsapp) => setShops(prev => prev.map(s => (s.id === shopId ? { ...s, whatsapp } : s)))}
        />
      )}
    </div>
  )
}
