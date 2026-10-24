import { useEffect, useState, useMemo } from "react"
import { supabase } from "@/lib/supabase"
import type { Material, Sale } from "@/types/database"
import { 
  Save, 
  Plus, 
  Trash2, 
  Search, 
  Printer, 
  Download, 
  Share2, 
  CheckCircle2, 
  ArrowLeft, 
  FileText, 
  List, 
  RefreshCw, 
  DollarSign, 
  X,
  Eye,
  RotateCcw
} from "lucide-react"
import { toast } from "sonner"
import { useOutletContext } from "react-router-dom"
import { t } from "@/lib/i18n"
import { getItemUnit, formatDate } from "@/lib/utils"
import { generateInstantBillPDF, shareInstantBillWhatsApp, type InstantBillData } from "@/lib/salesPdfUtils"

type SalesItemRow = {
  name: string
  name_te?: string | null
  category?: string
  quantity: number
  rate: number
  total: number
  unit: string
  availableStock?: number
}

const formatInr = (val: number) => new Intl.NumberFormat('en-IN').format(val || 0)

interface InstantBillProps {
  onBackToSales?: () => void
}

export function InstantBill({ onBackToSales }: InstantBillProps) {
  const { lang } = useOutletContext<{ lang: "en" | "te" }>()

  const [activeTab, setActiveTab] = useState<"new" | "history">("new")

  // Customer State
  const [customerName, setCustomerName] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [billDate, setBillDate] = useState(new Date().toISOString().split('T')[0])
  const [billNumber, setBillNumber] = useState(
    () => `INST-INV-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 100).toString().padStart(2, '0')}`
  )
  const [remarks, setRemarks] = useState("")

  // Items State
  const [materials, setMaterials] = useState<Material[]>([])
  const [stockMap, setStockMap] = useState<Record<string, number>>({})
  const [selectedItems, setSelectedItems] = useState<SalesItemRow[]>([])
  const [isItemModalOpen, setIsItemModalOpen] = useState(false)
  const [itemSearch, setItemSearch] = useState("")

  // Additional Expenses State
  const [additionalExpenses, setAdditionalExpenses] = useState<{ id: string, name: string, amount: number }[]>([])

  // Payment State
  const [paymentMode, setPaymentMode] = useState<"full" | "partial" | "unpaid">("full")
  const [paidAmount, setPaidAmount] = useState<number>(0)

  // Status & Saved Bill State
  const [loading, setLoading] = useState(false)
  const [savedBill, setSavedBill] = useState<InstantBillData | null>(null)

  // History State
  const [instantBillsList, setInstantBillsList] = useState<Sale[]>([])
  const [historySearch, setHistorySearch] = useState("")
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [viewingBillModal, setViewingBillModal] = useState<InstantBillData | null>(null)

  useEffect(() => {
    loadMaterialsAndStock()
    loadInstantBillsHistory()
  }, [])

  const loadMaterialsAndStock = async () => {
    try {
      // 1. Fetch sales materials
      const { data: mats } = await supabase
        .from('materials')
        .select('*')
        .order('category')
        .order('name')
      if (mats) setMaterials(mats)

      // 2. Fetch stock data: purchase items - sales
      const { data: purchaseItems } = await supabase
        .from('purchase_items')
        .select('item_name, quantity')

      const { data: allSales } = await supabase
        .from('sales')
        .select('items')

      const purchasedMap: Record<string, number> = {}
      purchaseItems?.forEach(pi => {
        if (!pi.item_name) return
        const key = pi.item_name.trim().toLowerCase()
        purchasedMap[key] = (purchasedMap[key] || 0) + Number(pi.quantity || 0)
      })

      const soldMap: Record<string, number> = {}
      allSales?.forEach(s => {
        const itemsObj = s.items || {}
        Object.entries(itemsObj)
          .filter(([k]) => k !== '_additional_expenses')
          .forEach(([_, item]: any) => {
            if (!item?.name) return
            const key = item.name.trim().toLowerCase()
            soldMap[key] = (soldMap[key] || 0) + Number(item.quantity || 0)
          })
      })

      const stockResult: Record<string, number> = {}
      mats?.forEach(m => {
        const key = m.name.trim().toLowerCase()
        const pQty = purchasedMap[key] || 0
        const sQty = soldMap[key] || 0
        stockResult[m.name] = Math.max(0, pQty - sQty)
      })
      setStockMap(stockResult)
    } catch (e) {
      console.error("Error loading materials or stock:", e)
    }
  }

  const loadInstantBillsHistory = async () => {
    setLoadingHistory(true)
    try {
      // Instant bills have invoice_number starting with INST- or remarks starting with [INSTANT_BILL]
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .or('invoice_number.ilike.INST-%,remarks.ilike.%[INSTANT_BILL]%')
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })

      if (error) throw error
      if (data) setInstantBillsList(data)
    } catch (e: any) {
      console.error("Error loading instant bills history:", e)
    } finally {
      setLoadingHistory(false)
    }
  }

  // Calculations
  const itemsTotal = selectedItems.reduce((sum, i) => sum + (Number(i.total) || 0), 0)
  const additionalExpensesTotal = additionalExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  const grandTotal = Number((itemsTotal + additionalExpensesTotal).toFixed(2))

  // Keep paidAmount in sync with paymentMode
  useEffect(() => {
    if (paymentMode === "full") {
      setPaidAmount(grandTotal)
    } else if (paymentMode === "unpaid") {
      setPaidAmount(0)
    }
  }, [grandTotal, paymentMode])

  const actualPaid = Math.min(grandTotal, Math.max(0, Number(paidAmount || 0)))
  const remainingBalance = Math.max(0, Number((grandTotal - actualPaid).toFixed(2)))

  const derivedPaymentStatus: 'Completed' | 'Partial Payment' | 'Pending' = useMemo(() => {
    if (grandTotal === 0) return 'Completed'
    if (actualPaid >= grandTotal) return 'Completed'
    if (actualPaid > 0) return 'Partial Payment'
    return 'Pending'
  }, [grandTotal, actualPaid])

  const handleAddItem = (mat: Material) => {
    if (selectedItems.some(i => i.name.toLowerCase() === mat.name.toLowerCase())) {
      return toast.error(lang === 'te' ? "ఈ వస్తువు ఇప్పటికే జోడించబడింది." : "This item has already been added.")
    }

    const defaultRate = mat.default_cost !== undefined && mat.default_cost !== null ? Number(mat.default_cost) : 0
    const unit = mat.unit || getItemUnit(mat.name, 'sales', materials)
    const availStock = stockMap[mat.name] !== undefined ? stockMap[mat.name] : undefined

    setSelectedItems(prev => [
      ...prev,
      {
        name: mat.name,
        name_te: mat.name_te,
        category: mat.category,
        quantity: 0,
        rate: defaultRate,
        total: 0,
        unit,
        availableStock: availStock
      }
    ])
    setIsItemModalOpen(false)
    setItemSearch("")
  }

  const updateItem = (index: number, field: 'quantity' | 'rate', value: number) => {
    setSelectedItems(prev => {
      const copy = [...prev]
      const target = { ...copy[index] }
      
      const numVal = Math.max(0, Number(value) || 0)
      target[field] = numVal

      if (field === 'quantity' && target.availableStock !== undefined && target.availableStock > 0 && numVal > target.availableStock) {
        toast.warning(
          lang === 'te' 
            ? `హెచ్చరిక: ${target.name} కోసం స్టాక్ (${target.availableStock} ${target.unit}) కంటే ఎక్కువ పరిమాణం నమోదు చేయబడింది.`
            : `Warning: Quantity exceeds available stock (${target.availableStock} ${target.unit}) for ${target.name}.`
        )
      }

      target.total = Number((target.quantity * target.rate).toFixed(2))
      copy[index] = target
      return copy
    })
  }

  const removeItem = (index: number) => {
    setSelectedItems(prev => prev.filter((_, i) => i !== index))
  }

  const handleAddExpense = () => {
    setAdditionalExpenses(prev => [...prev, { id: crypto.randomUUID(), name: "", amount: 0 }])
  }

  const updateExpense = (id: string, field: 'name' | 'amount', value: any) => {
    setAdditionalExpenses(prev => prev.map(exp => {
      if (exp.id === id) {
        if (field === 'amount') {
          return { ...exp, amount: Math.max(0, Number(value) || 0) }
        }
        return { ...exp, [field]: value }
      }
      return exp
    }))
  }

  const removeExpense = (id: string) => {
    setAdditionalExpenses(prev => prev.filter(exp => exp.id !== id))
  }

  const handleSaveBill = async () => {
    const trimmedName = customerName.trim()
    if (!trimmedName) {
      return toast.error(t("errCustomerName", lang))
    }

    const cleanPhone = customerPhone.trim().replace(/\D/g, '')
    if (cleanPhone && cleanPhone.length !== 10) {
      return toast.error(lang === 'te' ? "ఫోన్ నంబరు సరిగ్గా 10 అంకెలు ఉండాలి" : "Customer phone number must be exactly 10 digits")
    }

    const validItems = selectedItems.filter(i => i.quantity > 0)
    if (validItems.length === 0) {
      return toast.error(t("errNoItems", lang))
    }

    if (grandTotal <= 0) {
      return toast.error(lang === 'te' ? "బిల్లు మొత్తం 0 కంటే ఎక్కువగా ఉండాలి" : "Total amount must be greater than 0")
    }

    setLoading(true)
    try {
      const itemsJson = validItems.reduce((acc, curr) => ({
        ...acc,
        [curr.name]: {
          name: curr.name,
          name_te: curr.name_te || null,
          quantity: curr.quantity,
          rate: curr.rate,
          total: curr.total,
          unit: curr.unit
        }
      }), {})

      const formattedExpenses = additionalExpenses
        .filter(e => e.name.trim() || Number(e.amount) > 0)
        .map(e => ({ name: e.name.trim() || 'Expense', amount: Number(e.amount) || 0 }))

      const initialHistory = actualPaid > 0 ? [{
        id: crypto.randomUUID(),
        date: billDate,
        amount: actualPaid,
        remainingBalance: remainingBalance,
        remarks: actualPaid >= grandTotal ? "Full Payment (Instant Bill)" : "Advance / Partial Payment"
      }] : []

      const formattedRemarks = `[INSTANT_BILL] ${remarks.trim()}`.trim()

      const salePayload: any = {
        date: billDate,
        buyer_name: trimmedName,
        driver_phone: cleanPhone || null,
        total_amount: grandTotal,
        advance: actualPaid,
        payment_status: derivedPaymentStatus,
        partial_payment: 0,
        payment_history: initialHistory,
        remarks: formattedRemarks,
        items: {
          ...itemsJson,
          ...(formattedExpenses.length > 0 ? { _additional_expenses: formattedExpenses } : {})
        },
        additional_expenses: formattedExpenses,
        invoice_number: billNumber
      }

      let { data: saleData, error: saleError } = await supabase
        .from('sales')
        .insert([salePayload])
        .select()
        .single()

      if (saleError && (saleError.message?.includes('additional_expenses') || saleError.code === 'PGRST204')) {
        delete salePayload.additional_expenses
        const retry = await supabase.from('sales').insert([salePayload]).select().single()
        saleData = retry.data
        saleError = retry.error
      }

      if (saleError) throw saleError

      // Rate Rule: DO NOT call updateMaterialRates here! Instant Bill rates are strictly for this bill.

      const savedInstantBillData: InstantBillData = {
        id: saleData.id,
        invoiceNumber: billNumber,
        customerName: trimmedName,
        customerPhone: cleanPhone || null,
        date: billDate,
        items: validItems,
        itemsTotal,
        additionalExpenses: formattedExpenses,
        additionalExpensesTotal,
        grandTotal,
        advance: actualPaid,
        remainingBalance,
        paymentStatus: derivedPaymentStatus,
        paymentHistory: initialHistory,
        remarks: formattedRemarks
      }

      setSavedBill(savedInstantBillData)
      toast.success(t("instantBillSaved", lang))
      loadInstantBillsHistory()
      loadMaterialsAndStock() // Refresh stock
    } catch (err: any) {
      console.error("Save Instant Bill Error:", err)
      toast.error(err.message || "Error saving Instant Bill")
    } finally {
      setLoading(false)
    }
  }

  const resetFormForNewBill = () => {
    setCustomerName("")
    setCustomerPhone("")
    setBillDate(new Date().toISOString().split('T')[0])
    setBillNumber(`INST-INV-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 100).toString().padStart(2, '0')}`)
    setSelectedItems([])
    setAdditionalExpenses([])
    setRemarks("")
    setPaymentMode("full")
    setPaidAmount(0)
    setSavedBill(null)
  }

  const reopenBillInForm = (billRecord: Sale) => {
    const itemsJson = billRecord.items || {}
    const parsedItems: SalesItemRow[] = Object.entries(itemsJson)
      .filter(([k]) => k !== '_additional_expenses')
      .map(([_, i]: [string, any]) => {
        const mat = materials.find(m => m.name.toLowerCase() === (i.name || '').toLowerCase())
        return {
          name: i.name,
          name_te: i.name_te || mat?.name_te || null,
          category: mat?.category,
          quantity: Number(i.quantity) || 0,
          rate: Number(i.rate) || 0,
          total: Number(i.total) || 0,
          unit: i.unit || getItemUnit(i.name, 'sales', materials),
          availableStock: stockMap[i.name]
        }
      })

    const rawExpenses = Array.isArray(billRecord.additional_expenses) && billRecord.additional_expenses.length > 0
      ? billRecord.additional_expenses
      : (Array.isArray(billRecord.items?._additional_expenses) ? billRecord.items._additional_expenses : [])

    const parsedExpenses = rawExpenses.map((e: any) => ({
      id: crypto.randomUUID(),
      name: String(e.name || ''),
      amount: Number(e.amount || 0)
    }))

    const cleanRemarks = (billRecord.remarks || '').replace(/^\[INSTANT_BILL\]\s*/, '').trim()

    setCustomerName(billRecord.buyer_name || "")
    setCustomerPhone(billRecord.driver_phone || "")
    setBillDate(billRecord.date || new Date().toISOString().split('T')[0])
    setBillNumber(`INST-INV-${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 100).toString().padStart(2, '0')}`) // Generate fresh number for reissued/copied bill
    setSelectedItems(parsedItems)
    setAdditionalExpenses(parsedExpenses)
    setRemarks(cleanRemarks)
    setPaidAmount(Number(billRecord.advance || 0))
    setPaymentMode(
      billRecord.payment_status === 'Completed' 
        ? 'full' 
        : (Number(billRecord.advance || 0) > 0 ? 'partial' : 'unpaid')
    )
    setSavedBill(null)
    setActiveTab("new")
    setViewingBillModal(null)
    toast.info(lang === 'te' ? "బిల్లు వివరాలు ఫారమ్‌లోకి లోడ్ చేయబడ్డాయి" : "Bill loaded into form for editing/re-issue")
  }

  const handlePdfAction = async (action: 'download' | 'print') => {
    if (!savedBill) return
    await generateInstantBillPDF(savedBill, action, lang)
  }

  const handleWhatsAppAction = async () => {
    if (!savedBill) return
    await shareInstantBillWhatsApp(savedBill, lang)
  }

  const filteredMaterials = materials.filter(m => {
    if (!itemSearch.trim()) return true
    const q = itemSearch.toLowerCase()
    return (
      m.name.toLowerCase().includes(q) ||
      (m.name_te && m.name_te.toLowerCase().includes(q)) ||
      (m.category && m.category.toLowerCase().includes(q))
    )
  })

  const filteredHistory = instantBillsList.filter(b => {
    if (!historySearch.trim()) return true
    const q = historySearch.toLowerCase()
    return (
      (b.buyer_name && b.buyer_name.toLowerCase().includes(q)) ||
      (b.invoice_number && b.invoice_number.toLowerCase().includes(q)) ||
      (b.driver_phone && b.driver_phone.includes(q)) ||
      (b.date && b.date.includes(q))
    )
  })

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {onBackToSales && (
              <button
                onClick={onBackToSales}
                className="p-1.5 rounded-lg border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors mr-1"
                title={t("backToSales", lang)}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <span className="text-amber-500 font-extrabold">⚡</span>
              {t("instantBill", lang)}
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            {t("instantBillDesc", lang)}
          </p>
        </div>

        {/* Tab Toggle: New Bill vs Saved Bills */}
        <div className="flex bg-muted/60 p-1 rounded-xl border self-start sm:self-auto">
          <button
            onClick={() => setActiveTab("new")}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center transition-all ${
              activeTab === "new"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            {t("newInstantBill", lang)}
          </button>
          <button
            onClick={() => {
              setActiveTab("history")
              loadInstantBillsHistory()
            }}
            className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center transition-all ${
              activeTab === "history"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <List className="w-3.5 h-3.5 mr-1.5" />
            {t("instantBillsHistory", lang)} ({instantBillsList.length})
          </button>
        </div>
      </div>

      {/* ======================= TAB 1: NEW INSTANT BILL ======================= */}
      {activeTab === "new" && (
        <div className="space-y-6">
          {/* Post-Save Success Banner */}
          {savedBill && (
            <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-5 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm animate-in fade-in">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <h3 className="font-bold text-emerald-950 dark:text-emerald-200 text-base">
                    {t("instantBillSaved", lang)}
                  </h3>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {lang === 'te' ? "బిల్లు సంఖ్య" : "Bill Number"}: <span className="font-mono font-bold">#{savedBill.invoiceNumber}</span> | {savedBill.customerName} | ₹{formatInr(savedBill.grandTotal)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => handlePdfAction('download')}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center shadow-sm transition-colors"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  {t("downloadPdf", lang)}
                </button>
                <button
                  onClick={() => handlePdfAction('print')}
                  className="bg-background hover:bg-muted text-foreground border px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center shadow-sm transition-colors"
                >
                  <Printer className="w-3.5 h-3.5 mr-1.5" />
                  {t("print", lang)}
                </button>
                <button
                  onClick={handleWhatsAppAction}
                  className="bg-green-600 hover:bg-green-700 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center shadow-sm transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5 mr-1.5" />
                  {t("whatsAppShare", lang)}
                </button>
                <button
                  onClick={resetFormForNewBill}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center shadow-sm transition-colors ml-1"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  {t("createAnotherBill", lang)}
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Customer Details & Items Table */}
            <div className="lg:col-span-2 space-y-6">
              {/* 1. Customer Details Card */}
              <div className="bg-card p-5 rounded-2xl border shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <h2 className="text-sm font-bold flex items-center gap-2 text-foreground uppercase tracking-wider">
                    <FileText className="w-4 h-4 text-primary" />
                    {lang === 'te' ? "కస్టమర్ వివరాలు" : "Customer Details"}
                  </h2>
                  <span className="text-xs font-mono bg-muted/60 px-2 py-0.5 rounded text-muted-foreground">
                    #{billNumber}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Customer Name */}
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                      <span>{t("customerName", lang)}</span>
                      <span className="text-red-500 font-bold">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder={lang === 'te' ? "కస్టమర్ పేరు..." : "e.g. Ramesh Kumar"}
                      value={customerName}
                      onChange={e => setCustomerName(e.target.value)}
                      className="w-full bg-background border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
                    />
                  </div>

                  {/* Customer Phone */}
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                      <span>{t("customerPhone", lang)}</span>
                      <span className="text-muted-foreground text-[10px]">({lang === 'te' ? "ఐచ్ఛికం" : "Optional"})</span>
                    </label>
                    <input
                      type="tel"
                      maxLength={10}
                      placeholder="10-digit mobile"
                      value={customerPhone}
                      onChange={e => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
                      className="w-full bg-background border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-mono"
                    />
                  </div>

                  {/* Bill Date */}
                  <div className="space-y-1 sm:col-span-1">
                    <label className="text-xs font-semibold text-foreground">
                      {t("date", lang)}
                    </label>
                    <input
                      type="date"
                      value={billDate}
                      onChange={e => setBillDate(e.target.value)}
                      className="w-full bg-background border rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Billing Items Table Card */}
              <div className="bg-card p-5 rounded-2xl border shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <h2 className="text-sm font-bold flex items-center gap-2 text-foreground uppercase tracking-wider">
                    <DollarSign className="w-4 h-4 text-primary" />
                    {lang === 'te' ? "సేల్స్ వస్తువులు" : "Sales Items"} ({selectedItems.length})
                  </h2>

                  <button
                    type="button"
                    onClick={() => setIsItemModalOpen(true)}
                    className="bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 rounded-xl text-xs font-bold flex items-center transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    {lang === 'te' ? "వస్తువును జోడించు" : "Add Sales Item"}
                  </button>
                </div>

                {selectedItems.length === 0 ? (
                  <div className="p-8 text-center border-2 border-dashed rounded-xl bg-muted/10 space-y-3">
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center mx-auto text-muted-foreground">
                      <Plus className="w-5 h-5" />
                    </div>
                    <p className="text-sm text-muted-foreground font-medium">
                      {lang === 'te'
                        ? "ఇంకా వస్తువులు జోడించబడలేదు. బిల్లులో చేర్చడానికి పైనున్న 'వస్తువును జోడించు' బటన్ నొక్కండి."
                        : "No items added yet. Click 'Add Sales Item' above to select materials configured in Settings."}
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsItemModalOpen(true)}
                      className="bg-primary text-primary-foreground text-xs font-semibold px-4 py-2 rounded-xl shadow-sm hover:bg-primary/90 transition-colors"
                    >
                      {lang === 'te' ? "వస్తువును ఎంచుకోండి" : "Browse Sales Materials"}
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b text-muted-foreground font-semibold bg-muted/30">
                          <th className="py-2.5 px-3">#</th>
                          <th className="py-2.5 px-3">{lang === 'te' ? "వస్తువు పేరు" : "Item"}</th>
                          <th className="py-2.5 px-3 text-right">{t("quantity", lang)}</th>
                          <th className="py-2.5 px-2">{t("unit", lang)}</th>
                          <th className="py-2.5 px-3 text-right">{t("rate", lang)} (₹)</th>
                          <th className="py-2.5 px-3 text-right">{t("lineTotal", lang)} (₹)</th>
                          <th className="py-2.5 px-2 text-center"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {selectedItems.map((item, idx) => (
                          <tr key={item.name} className="hover:bg-muted/20 transition-colors">
                            <td className="py-3 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                            <td className="py-3 px-3">
                              <div className="font-semibold text-foreground">
                                {lang === 'te' && item.name_te ? item.name_te : item.name}
                              </div>
                              {item.availableStock !== undefined && (
                                <div className="text-[10px] text-muted-foreground">
                                  {t("availableStock", lang)}: <span className="font-semibold">{item.availableStock} {item.unit}</span>
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right w-28">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.quantity === 0 ? "" : item.quantity}
                                onChange={e => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                                placeholder="0"
                                className="w-full bg-background border rounded-lg px-2.5 py-1.5 text-right font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 font-bold"
                              />
                            </td>
                            <td className="py-3 px-2 text-muted-foreground font-medium">
                              <span className="bg-muted px-2 py-0.5 rounded text-[11px] font-semibold">
                                {item.unit}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right w-28">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.rate === 0 ? "" : item.rate}
                                onChange={e => updateItem(idx, 'rate', parseFloat(e.target.value) || 0)}
                                placeholder="0.00"
                                title={lang === 'te' ? "రేటు ఈ బిల్లుకు మాత్రమే వర్తిస్తుంది" : "Rate applies to this instant bill only"}
                                className="w-full bg-background border border-amber-300 dark:border-amber-700/60 rounded-lg px-2.5 py-1.5 text-right font-mono text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 font-bold"
                              />
                            </td>
                            <td className="py-3 px-3 text-right font-mono font-bold text-foreground">
                              ₹{formatInr(item.total)}
                            </td>
                            <td className="py-3 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeItem(idx)}
                                className="p-1 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-red-500 transition-colors"
                                title={t("remove", lang)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* 3. Additional Expenses Section */}
              <div className="bg-card p-5 rounded-2xl border shadow-sm space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                    {t("additionalExpenses", lang)} ({additionalExpenses.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleAddExpense}
                    className="text-xs text-primary hover:underline font-semibold flex items-center"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    {t("addExpense", lang)}
                  </button>
                </div>

                {additionalExpenses.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic py-1">
                    {lang === 'te' ? "అదనపు ఖర్చులు లేవు (డెలివరీ, హమాలీ మొదలైనవి అవసరమైతే జోడించండి)" : "No additional expenses (delivery, packing, loading, etc.)."}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {additionalExpenses.map(exp => (
                      <div key={exp.id} className="flex items-center gap-3">
                        <input
                          type="text"
                          placeholder={lang === 'te' ? "ఖర్చు పేరు (ఉదా. డెలివరీ)" : "Expense name (e.g. Delivery / Packing)"}
                          value={exp.name}
                          onChange={e => updateExpense(exp.id, 'name', e.target.value)}
                          className="flex-1 bg-background border rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                        <div className="w-32 flex items-center gap-1">
                          <span className="text-xs text-muted-foreground font-mono">₹</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="0"
                            value={exp.amount === 0 ? "" : exp.amount}
                            onChange={e => updateExpense(exp.id, 'amount', e.target.value)}
                            className="w-full bg-background border rounded-lg px-2.5 py-1.5 text-right text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-primary/40"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeExpense(exp.id)}
                          className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Remarks */}
              <div className="bg-card p-4 rounded-2xl border shadow-sm">
                <label className="text-xs font-semibold text-foreground block mb-1">
                  {t("remarks", lang)}
                </label>
                <input
                  type="text"
                  placeholder={lang === 'te' ? "అదనపు సూచనలు లేదా రిమార్క్స్..." : "Optional notes, payment reference, or vehicle details..."}
                  value={remarks}
                  onChange={e => setRemarks(e.target.value)}
                  className="w-full bg-background border rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            {/* Right 1 Col: Summary & Payment Box */}
            <div className="space-y-6">
              <div className="bg-card p-5 rounded-2xl border shadow-sm space-y-5 sticky top-4">
                <h2 className="text-sm font-bold flex items-center gap-2 text-foreground uppercase tracking-wider border-b pb-3">
                  <DollarSign className="w-4 h-4 text-primary" />
                  {lang === 'te' ? "బిల్లు సారాంశం & చెల్లింపు" : "Bill Summary & Payment"}
                </h2>

                {/* Subtotals */}
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>{t("itemsTotal", lang)}</span>
                    <span className="font-mono font-semibold text-foreground">₹{formatInr(itemsTotal)}</span>
                  </div>

                  {additionalExpensesTotal > 0 && (
                    <div className="flex justify-between items-center text-muted-foreground">
                      <span>{t("additionalExpensesTotal", lang)}</span>
                      <span className="font-mono font-semibold text-foreground">₹{formatInr(additionalExpensesTotal)}</span>
                    </div>
                  )}

                  <div className="border-t pt-3 flex justify-between items-center">
                    <span className="font-bold text-sm text-foreground">{t("grandTotal", lang)}</span>
                    <span className="font-mono font-extrabold text-lg text-primary">₹{formatInr(grandTotal)}</span>
                  </div>
                </div>

                {/* Payment Mode Selector */}
                <div className="space-y-2 border-t pt-4">
                  <label className="text-xs font-bold text-foreground block">
                    {t("paymentMode", lang)}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 bg-muted/40 p-1 rounded-xl border">
                    <button
                      type="button"
                      onClick={() => setPaymentMode("full")}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-center transition-all ${
                        paymentMode === "full"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {lang === 'te' ? "పూర్తి" : "Full"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode("partial")}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-center transition-all ${
                        paymentMode === "partial"
                          ? "bg-amber-600 text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {lang === 'te' ? "పాక్షిక" : "Partial"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMode("unpaid")}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-bold text-center transition-all ${
                        paymentMode === "unpaid"
                          ? "bg-red-600 text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {lang === 'te' ? "బాకీ" : "Credit"}
                    </button>
                  </div>
                </div>

                {/* Paid Amount Input */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex justify-between">
                    <span>{t("paidAmount", lang)}</span>
                    <span className="font-mono font-bold text-emerald-600">₹{formatInr(actualPaid)}</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={grandTotal}
                    step="any"
                    value={paidAmount === 0 ? "" : paidAmount}
                    onChange={e => {
                      const val = parseFloat(e.target.value) || 0
                      setPaidAmount(val)
                      if (val >= grandTotal) {
                        setPaymentMode("full")
                      } else if (val > 0) {
                        setPaymentMode("partial")
                      } else {
                        setPaymentMode("unpaid")
                      }
                    }}
                    placeholder="0.00"
                    className="w-full bg-background border rounded-xl px-3 py-2 text-sm font-mono font-bold text-right focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                {/* Remaining Balance Display */}
                <div className="bg-muted/30 p-3.5 rounded-xl border flex justify-between items-center">
                  <span className="text-xs font-semibold text-foreground">
                    {t("remainingBalance", lang)}
                  </span>
                  <span className={`text-base font-mono font-extrabold ${remainingBalance === 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    ₹{formatInr(remainingBalance)}
                  </span>
                </div>

                {/* Status Badge */}
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-muted-foreground">{t("status", lang)}:</span>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                    derivedPaymentStatus === 'Completed'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : derivedPaymentStatus === 'Partial Payment'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                  }`}>
                    {derivedPaymentStatus}
                  </span>
                </div>

                {/* Submit Action */}
                <div className="pt-2">
                  <button
                    type="button"
                    disabled={loading || !customerName.trim() || selectedItems.filter(i => i.quantity > 0).length === 0}
                    onClick={handleSaveBill}
                    className="w-full bg-primary hover:bg-primary/90 text-primary-foreground py-3 rounded-xl font-bold text-sm flex items-center justify-center shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? (
                      <RefreshCw className="w-4 h-4 animate-spin mr-2" />
                    ) : (
                      <Save className="w-4 h-4 mr-2" />
                    )}
                    {lang === 'te' ? "ఇన్‌స్టంట్ బిల్లును భద్రపరచండి" : "Save Instant Bill"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================= TAB 2: SAVED BILLS HISTORY ======================= */}
      {activeTab === "history" && (
        <div className="space-y-4">
          {/* Search bar & Refresh */}
          <div className="bg-card p-4 rounded-2xl border shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder={lang === 'te' ? "కస్టమర్ పేరు, ఫోన్ లేదా బిల్లు సంఖ్యతో శోధించండి..." : "Search customer, phone, or bill #..."}
                value={historySearch}
                onChange={e => setHistorySearch(e.target.value)}
                className="w-full bg-background border rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
            </div>

            <button
              onClick={loadInstantBillsHistory}
              disabled={loadingHistory}
              className="px-3.5 py-2 border rounded-xl text-xs font-semibold hover:bg-muted text-foreground flex items-center transition-colors self-end sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loadingHistory ? 'animate-spin' : ''}`} />
              {lang === 'te' ? "తాజాకరించు" : "Refresh"}
            </button>
          </div>

          {/* Bills List Table */}
          <div className="bg-card rounded-2xl border shadow-sm overflow-hidden">
            {loadingHistory ? (
              <div className="p-12 text-center text-xs text-muted-foreground">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary" />
                {lang === 'te' ? "బిల్లులు లోడ్ అవుతున్నాయి..." : "Loading saved instant bills..."}
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="p-12 text-center text-xs text-muted-foreground space-y-2">
                <FileText className="w-8 h-8 mx-auto text-muted-foreground/50" />
                <p>{t("noInstantBills", lang)}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground font-semibold bg-muted/30">
                      <th className="py-3 px-4">{t("billNumber", lang)}</th>
                      <th className="py-3 px-4">{t("date", lang)}</th>
                      <th className="py-3 px-4">{t("customerName", lang)}</th>
                      <th className="py-3 px-4">{t("customerPhone", lang)}</th>
                      <th className="py-3 px-4 text-right">{t("grandTotal", lang)} (₹)</th>
                      <th className="py-3 px-4 text-right">{t("advance", lang)} (₹)</th>
                      <th className="py-3 px-4 text-right">{t("remainingBalance", lang)} (₹)</th>
                      <th className="py-3 px-4 text-center">{t("status", lang)}</th>
                      <th className="py-3 px-4 text-center">{lang === 'te' ? "చర్యలు" : "Actions"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredHistory.map(bill => {
                      const bTotal = Number(bill.total_amount || 0)
                      const bAdv = Number(bill.advance || 0)
                      const bBal = Math.max(0, Number((bTotal - bAdv).toFixed(2)))
                      const cleanPhone = bill.driver_phone || "-"

                      const billObjForPdf: InstantBillData = {
                        id: bill.id,
                        invoiceNumber: bill.invoice_number || 'INV-000000',
                        customerName: bill.buyer_name || 'Customer',
                        customerPhone: bill.driver_phone || null,
                        date: bill.date,
                        items: Object.entries(bill.items || {})
                          .filter(([k]) => k !== '_additional_expenses')
                          .map(([_, i]: [string, any]) => ({
                            name: i.name,
                            name_te: i.name_te || null,
                            quantity: Number(i.quantity) || 0,
                            rate: Number(i.rate) || 0,
                            total: Number(i.total) || 0,
                            unit: i.unit
                          })),
                        itemsTotal: bTotal,
                        grandTotal: bTotal,
                        advance: bAdv,
                        remainingBalance: bBal,
                        paymentStatus: (bill.payment_status as any) || 'Completed',
                        paymentHistory: (bill.payment_history as any) || [],
                        remarks: bill.remarks
                      }

                      return (
                        <tr key={bill.id} className="hover:bg-muted/20 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-foreground">
                            #{bill.invoice_number}
                          </td>
                          <td className="py-3.5 px-4 text-muted-foreground whitespace-nowrap">
                            {formatDate(bill.date)}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-foreground">
                            {bill.buyer_name}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-muted-foreground">
                            {cleanPhone}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-foreground">
                            ₹{formatInr(bTotal)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-emerald-600 font-semibold">
                            ₹{formatInr(bAdv)}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold">
                            <span className={bBal === 0 ? 'text-emerald-600' : 'text-red-500'}>
                              ₹{formatInr(bBal)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              bill.payment_status === 'Completed'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : bill.payment_status === 'Partial Payment'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                            }`}>
                              {bill.payment_status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {/* View Details */}
                              <button
                                onClick={() => setViewingBillModal(billObjForPdf)}
                                className="p-1.5 rounded-lg border hover:bg-muted text-foreground transition-colors"
                                title={t("viewDetails", lang)}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>

                              {/* Download PDF */}
                              <button
                                onClick={() => generateInstantBillPDF(billObjForPdf, 'download', lang)}
                                className="p-1.5 rounded-lg border hover:bg-muted text-foreground transition-colors"
                                title={t("downloadPdf", lang)}
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>

                              {/* Print */}
                              <button
                                onClick={() => generateInstantBillPDF(billObjForPdf, 'print', lang)}
                                className="p-1.5 rounded-lg border hover:bg-muted text-foreground transition-colors"
                                title={t("print", lang)}
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>

                              {/* WhatsApp */}
                              <button
                                onClick={() => shareInstantBillWhatsApp(billObjForPdf, lang)}
                                className="p-1.5 rounded-lg border hover:bg-green-50 dark:hover:bg-green-950/40 text-green-600 transition-colors"
                                title={t("whatsAppShare", lang)}
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>

                              {/* Reopen / Edit */}
                              <button
                                onClick={() => reopenBillInForm(bill)}
                                className="p-1.5 rounded-lg border hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-600 transition-colors"
                                title={t("reopenBill", lang)}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================= MODAL 1: ADD ITEM SELECTION ======================= */}
      {isItemModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-lg rounded-2xl border shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b flex justify-between items-center bg-muted/20">
              <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Plus className="w-4 h-4 text-primary" />
                {lang === 'te' ? "సేల్స్ వస్తువును ఎంచుకోండి" : "Select Sales Item"}
              </h3>
              <button
                onClick={() => setIsItemModalOpen(false)}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b bg-background">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder={lang === 'te' ? "వస్తువు పేరు లేదా వర్గంతో శోధించండి..." : "Search items or categories..."}
                  value={itemSearch}
                  onChange={e => setItemSearch(e.target.value)}
                  autoFocus
                  className="w-full bg-muted/40 border rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredMaterials.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  {lang === 'te' ? "వస్తువులు కనుగొనబడలేదు." : "No materials found."}
                </div>
              ) : (
                filteredMaterials.map(mat => {
                  const isAdded = selectedItems.some(i => i.name.toLowerCase() === mat.name.toLowerCase())
                  const avail = stockMap[mat.name]

                  return (
                    <div
                      key={mat.id}
                      onClick={() => !isAdded && handleAddItem(mat)}
                      className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                        isAdded
                          ? 'opacity-40 bg-muted cursor-not-allowed'
                          : 'cursor-pointer hover:bg-muted/40 hover:border-primary/40 bg-card'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-xs text-foreground flex items-center gap-2">
                          <span>{lang === 'te' && mat.name_te ? mat.name_te : mat.name}</span>
                          <span className="text-[10px] bg-muted px-2 py-0.5 rounded font-mono text-muted-foreground">
                            {mat.category}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-3">
                          <span>{t("rate", lang)}: <span className="font-mono font-bold text-foreground">₹{formatInr(mat.default_cost)}</span> / {mat.unit || 'Kg'}</span>
                          {avail !== undefined && (
                            <span>{t("availableStock", lang)}: <span className="font-mono font-semibold">{avail} {mat.unit || 'Kg'}</span></span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isAdded}
                        className={`text-xs px-3 py-1.5 rounded-lg font-bold flex items-center ${
                          isAdded
                            ? 'bg-muted text-muted-foreground'
                            : 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm'
                        }`}
                      >
                        {isAdded ? (
                          <span>{lang === 'te' ? "జోడించబడింది" : "Added"}</span>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5 mr-1" />
                            {lang === 'te' ? "ఎంచుకోండి" : "Select"}
                          </>
                        )}
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================= MODAL 2: VIEW BILL DETAILS ======================= */}
      {viewingBillModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-2xl rounded-2xl border shadow-2xl flex flex-col max-h-[90vh] overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-4 border-b flex justify-between items-center bg-muted/20">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <h3 className="font-bold text-sm text-foreground">
                  {lang === 'te' ? "ఇన్‌స్టంట్ బిల్లు వివరాలు" : "Instant Bill Details"} — #{viewingBillModal.invoiceNumber}
                </h3>
              </div>
              <button
                onClick={() => setViewingBillModal(null)}
                className="p-1 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {/* Meta Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-muted/20 rounded-xl text-xs">
                <div>
                  <span className="text-muted-foreground block">{t("customerName", lang)}</span>
                  <span className="font-bold text-foreground text-sm">{viewingBillModal.customerName}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">{t("customerPhone", lang)}</span>
                  <span className="font-mono font-semibold text-foreground">{viewingBillModal.customerPhone || "-"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">{t("date", lang)}</span>
                  <span className="font-semibold text-foreground">{formatDate(viewingBillModal.date)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">{t("status", lang)}</span>
                  <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold mt-0.5 ${
                    viewingBillModal.paymentStatus === 'Completed'
                      ? 'bg-emerald-100 text-emerald-800'
                      : viewingBillModal.paymentStatus === 'Partial Payment'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {viewingBillModal.paymentStatus}
                  </span>
                </div>
              </div>

              {/* Items Table */}
              <div className="border rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-muted/40 border-b font-semibold text-muted-foreground">
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">{lang === 'te' ? "వస్తువు" : "Item"}</th>
                      <th className="py-2.5 px-3 text-right">{t("quantity", lang)}</th>
                      <th className="py-2.5 px-3 text-right">{t("rate", lang)} (₹)</th>
                      <th className="py-2.5 px-3 text-right">{t("lineTotal", lang)} (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {viewingBillModal.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-semibold text-foreground">
                          {lang === 'te' && it.name_te ? it.name_te : it.name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">
                          {it.quantity} {it.unit || ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          ₹{formatInr(it.rate)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                          ₹{formatInr(it.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Summary Numbers */}
              <div className="bg-muted/30 p-4 rounded-xl border space-y-2 text-xs">
                <div className="flex justify-between items-center text-muted-foreground">
                  <span>{t("itemsTotal", lang)}</span>
                  <span className="font-mono font-semibold text-foreground">₹{formatInr(viewingBillModal.itemsTotal)}</span>
                </div>
                {viewingBillModal.additionalExpensesTotal && viewingBillModal.additionalExpensesTotal > 0 ? (
                  <div className="flex justify-between items-center text-muted-foreground">
                    <span>{t("additionalExpensesTotal", lang)}</span>
                    <span className="font-mono font-semibold text-foreground">₹{formatInr(viewingBillModal.additionalExpensesTotal)}</span>
                  </div>
                ) : null}
                <div className="border-t pt-2 flex justify-between items-center text-sm font-bold">
                  <span>{t("grandTotal", lang)}</span>
                  <span className="font-mono text-primary text-base">₹{formatInr(viewingBillModal.grandTotal)}</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground">{t("advance", lang)} / {t("paidAmount", lang)}</span>
                  <span className="font-mono font-semibold text-emerald-600">₹{formatInr(viewingBillModal.advance)}</span>
                </div>
                <div className="flex justify-between items-center text-xs border-t pt-1.5 font-bold">
                  <span>{t("remainingBalance", lang)}</span>
                  <span className={`font-mono ${viewingBillModal.remainingBalance === 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    ₹{formatInr(viewingBillModal.remainingBalance)}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="p-4 border-t bg-muted/20 flex items-center justify-between gap-3">
              <button
                onClick={() => setViewingBillModal(null)}
                className="px-4 py-2 border rounded-xl text-xs font-semibold hover:bg-muted"
              >
                {t("close", lang)}
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => generateInstantBillPDF(viewingBillModal, 'download', lang)}
                  className="bg-primary text-primary-foreground hover:bg-primary/90 px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center"
                >
                  <Download className="w-3.5 h-3.5 mr-1.5" />
                  {t("downloadPdf", lang)}
                </button>
                <button
                  onClick={() => generateInstantBillPDF(viewingBillModal, 'print', lang)}
                  className="bg-background hover:bg-muted border text-foreground px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center"
                >
                  <Printer className="w-3.5 h-3.5 mr-1.5" />
                  {t("print", lang)}
                </button>
                <button
                  onClick={() => shareInstantBillWhatsApp(viewingBillModal, lang)}
                  className="bg-green-600 hover:bg-green-700 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center"
                >
                  <Share2 className="w-3.5 h-3.5 mr-1.5" />
                  {t("whatsAppShare", lang)}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
