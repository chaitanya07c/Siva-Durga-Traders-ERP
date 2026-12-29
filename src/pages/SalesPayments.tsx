import { useEffect, useRef, useState } from "react"
import { supabase } from "@/lib/supabase"
import { fetchAllRows } from "@/lib/fetchAllRows"
import { useAuth } from "@/lib/auth"
import { Printer, Download, Share2, CheckCircle2, Eye, Clock, Search, Wallet, Trash2, Edit2, Plus } from "lucide-react"
import { toast } from "sonner"
import {
  fetchSalesBillBreakdowns,
  generateSalesBillPDF,
  shareSalesWhatsApp,
  formatQuantity,
  getBuyerBillFormatPreference,
  setBuyerBillFormatPreference,
  hasBuyerBillFormatPreference,
} from "@/lib/salesPdfUtils"
import type { GroupedSaleSession, SalesBillBreakdown, SalesBillFormat } from "@/lib/salesPdfUtils"
import { BillFormatSelector } from "@/components/BillFormatSelector"
import { useOutletContext, useSearchParams } from "react-router-dom"
import { t } from "@/lib/i18n"
import { formatDate, formatVehicleNumber, isValidVehicleNumber, isValidDriverName, isValidDriverPhone, toLocalDateString } from "@/lib/utils"
import { deleteSalesInvoice, PartlySavedError } from "@/lib/deletions"
import {
  changePaidTotal,
  closePaidInvoices,
  fetchInvoicesById,
  findSharedInvoices,
  groupFigures,
  paidEntries,
  planInvoiceEdit,
  reopenInvoices,
  sumPaid,
} from "@/lib/invoiceGroups"
import {
  APPLIED_IN_PAYMENT_REMARK,
  computeAvailableAdvance,
  fetchBuyerAdvanceTransactions,
  fetchBuyerOldBalances,
  payOldBalances,
  recordAdvanceTransaction,
  runUndo,
  splitBuyerPayment,
  spreadOverBills,
  totalReceivedOnBills,
  type BuyerAdvanceTransaction,
  type BuyerOldBalance,
  type OldBalanceHistoryEntry,
  type UndoStep,
} from "@/lib/buyerLedger"

const formatInr = (value: number) => new Intl.NumberFormat('en-IN').format(value)

export function SalesPayments() {
  const { lang } = useOutletContext<{ lang: "en" | "te" }>()
  const [searchParams] = useSearchParams()
  const [activeTab, setActiveTab] = useState<'Pending' | 'Completed' | 'Advance'>(searchParams.get('tab') === 'Completed' ? 'Completed' : 'Pending')
  const { isOwner } = useAuth()
  const [groupedSessions, setGroupedSessions] = useState<GroupedSaleSession[]>([])
  // Buyer Summary needs the pending invoices whichever tab is open
  const [pendingSessions, setPendingSessions] = useState<GroupedSaleSession[]>([])
  const [advanceTransactions, setAdvanceTransactions] = useState<BuyerAdvanceTransaction[]>([])
  const [oldBalancesList, setOldBalancesList] = useState<BuyerOldBalance[]>([])
  const [allBuyersList, setAllBuyersList] = useState<{ name: string; name_te?: string | null }[]>([])
  const [ledgerTableMissing, setLedgerTableMissing] = useState(false)
  const [recordAdvanceModalOpen, setRecordAdvanceModalOpen] = useState(false)
  const [advBuyerName, setAdvBuyerName] = useState("")
  const [advAmountInput, setAdvAmountInput] = useState<number>(0)
  const [advDateInput, setAdvDateInput] = useState(toLocalDateString())
  const [advRemarksInput, setAdvRemarksInput] = useState("")
  const [oldBalanceModalOpen, setOldBalanceModalOpen] = useState(false)
  const [editingOldBalance, setEditingOldBalance] = useState<BuyerOldBalance | null>(null)
  const [obBuyerName, setObBuyerName] = useState("")
  const [obAmountInput, setObAmountInput] = useState<number>(0)
  const [obPayInput, setObPayInput] = useState<number>(0)
  const [obDateInput, setObDateInput] = useState(toLocalDateString())
  const [obRemarksInput, setObRemarksInput] = useState("")
  const [buyerSummaryOpen, setBuyerSummaryOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") ?? "")
  const [overallPending, setOverallPending] = useState(0)
  const [overallCompleted, setOverallCompleted] = useState(0)
  const [overallAdvance, setOverallAdvance] = useState(0)

  const [detailsModal, setDetailsModal] = useState<{ session: GroupedSaleSession, bills: SalesBillBreakdown[] } | null>(null)
  
  const [paymentModal, setPaymentModal] = useState<GroupedSaleSession | null>(null)
  const [exportPromptSession, setExportPromptSession] = useState<GroupedSaleSession | null>(null)
  const [salesGroupExportPrompt, setSalesGroupExportPrompt] = useState<{ session: GroupedSaleSession, label: string } | null>(null)
  const [shareBillContext, setShareBillContext] = useState<{ session: GroupedSaleSession, bills?: SalesBillBreakdown[] } | null>(null)
  const [selectedBillFormat, setSelectedBillFormat] = useState<SalesBillFormat>("detailed")
  const [rememberFormatPreference, setRememberFormatPreference] = useState<boolean>(true)
  const [hasSavedBuyerPref, setHasSavedBuyerPref] = useState<boolean>(false)

  // Edit Invoice states
  const [editingInvoice, setEditingInvoice] = useState<SalesBillBreakdown | null>(null)
  const [editInvoiceDate, setEditInvoiceDate] = useState("")
  const [editInvoiceVehicleNumber, setEditInvoiceVehicleNumber] = useState("")
  const [editInvoiceDriverName, setEditInvoiceDriverName] = useState("")
  const [editInvoiceDriverPhone, setEditInvoiceDriverPhone] = useState("")
  const [editInvoiceRemarks, setEditInvoiceRemarks] = useState("")
  const [editInvoiceAdvance, setEditInvoiceAdvance] = useState(0)
  const [editInvoicePartialPayment, setEditInvoicePartialPayment] = useState(0)
  const [editInvoiceItems, setEditInvoiceItems] = useState<{ name: string, quantity: number, rate: number, total: number }[]>([])
  const [editInvoiceAdditionalExpenses, setEditInvoiceAdditionalExpenses] = useState<{ name: string, amount: number }[]>([])

  // Delete Invoice state
  const [deletingSalesBill, setDeletingSalesBill] = useState<SalesBillBreakdown | null>(null)

  const [paymentInputAmount, setPaymentInputAmount] = useState<number>(0)
  const [advanceInputAmount, setAdvanceInputAmount] = useState<number>(0)
  const [previousBalanceInput, setPreviousBalanceInput] = useState<number>(0)
  const [paymentRemarksInput, setPaymentRemarksInput] = useState<string>("")
  const [applyAdvanceInPayment, setApplyAdvanceInPayment] = useState<number>(0)
  const [savingPayment, setSavingPayment] = useState(false)
  const savingPaymentRef = useRef(false)
  const [editingPaymentHistoryIdx, setEditingPaymentHistoryIdx] = useState<number | null>(null)
  const [editHistDate, setEditHistDate] = useState<string>("")
  const [editHistAmount, setEditHistAmount] = useState<number>(0)

  const [buyerMobileMap, setBuyerMobileMap] = useState<Map<string, string>>(new Map())

  useEffect(() => {
    loadSessions()
  }, [activeTab])

  const loadSessions = async () => {
    const { data: buyersData } = await supabase.from('buyers').select('name, name_te, mobile')
    const buyerMap = new Map<string, string>()
    const mobileMap = new Map<string, string>()
    if (buyersData) {
      setAllBuyersList(buyersData)
      buyersData.forEach(b => {
        if (b.name_te) buyerMap.set(b.name, b.name_te)
        if (b.mobile) mobileMap.set(b.name, b.mobile)
      })
    }
    setBuyerMobileMap(mobileMap)

    const [advRes, obRes] = await Promise.all([
      fetchBuyerAdvanceTransactions(),
      fetchBuyerOldBalances(),
    ])
    setAdvanceTransactions(advRes.data)
    setOldBalancesList(obRes.data)
    setLedgerTableMissing(advRes.tableMissing || obRes.tableMissing)

    const { data } = await fetchAllRows((from, to) =>
      supabase
        .from('sales')
        .select('id, date, total_amount, advance, payment_status, buyer_name, partial_payment, payment_date, payment_history', { count: 'exact' })
        .order('date', { ascending: false })
        .order('id')
        .range(from, to)
    )

    if (data) {
      let pendingSum = 0
      let completedSum = 0
      let activeAdvanceSum = 0

      // Groups for Active Pending sessions (grouped strictly by buyer_name for pending/partially paid bills)
      const pendingMap = new Map<string, {
        id: string;
        buyer_name: string;
        raw_buyer_name: string;
        date: string;
        billsCount: number;
        overallTotal: number;
        advance: number;
        bill_ids: string[];
        partial_payment: number;
        payment_date?: string | null;
        payment_history: { id?: string, date: string, amount: number, remainingBalance?: number, remarks?: string }[];
        status: 'Pending' | 'Partial Payment' | 'Completed';
        remainingBalance: number;
        totalPaid: number;
      }>()

      // Groups for Completed sessions (grouped by buyer_name + completion batch / date)
      const completedMap = new Map<string, {
        id: string;
        buyer_name: string;
        raw_buyer_name: string;
        date: string;
        billsCount: number;
        overallTotal: number;
        advance: number;
        bill_ids: string[];
        partial_payment: number;
        payment_date?: string | null;
        payment_history: { id?: string, date: string, amount: number, remainingBalance?: number, remarks?: string }[];
        status: 'Pending' | 'Partial Payment' | 'Completed';
        remainingBalance: number;
        totalPaid: number;
      }>()

      data.forEach(d => {
        const rawName = d.buyer_name || 'Unknown Buyer'
        const displayName = lang === 'te' && buyerMap.has(rawName) ? buyerMap.get(rawName)! : rawName
        const billAmount = Number(d.total_amount || 0)
        const adv = Number(d.advance || 0)
        const isCompleted = d.payment_status === 'Completed'

        if (isCompleted) {
          completedSum += billAmount
          // Group completed bills that were completed together
          const batchKey = (Array.isArray(d.payment_history) && d.payment_history.length > 0)
            ? (d.payment_history[d.payment_history.length - 1] as any).id || `${d.payment_date || d.date}_${d.payment_history.length}`
            : (d.payment_date ? `${d.payment_date}_${d.partial_payment || 0}` : d.id)
          const key = `comp_${rawName}_${batchKey}`

          if (!completedMap.has(key)) {
            completedMap.set(key, {
              id: key,
              buyer_name: displayName,
              raw_buyer_name: rawName,
              date: d.date,
              billsCount: 0,
              overallTotal: 0,
              advance: 0,
              bill_ids: [],
              partial_payment: 0,
              payment_date: d.payment_date,
              payment_history: [],
              status: 'Completed',
              remainingBalance: 0,
              totalPaid: 0
            })
          }

          const s = completedMap.get(key)!
          s.billsCount += 1
          s.overallTotal += billAmount
          s.advance += adv
          s.bill_ids.push(d.id)
          if (new Date(d.date) > new Date(s.date)) {
            s.date = d.date
          }
          if (d.payment_date && (!s.payment_date || new Date(d.payment_date) > new Date(s.payment_date))) {
            s.payment_date = d.payment_date
          }

          if (Array.isArray(d.payment_history) && d.payment_history.length > 0) {
            d.payment_history.forEach((h: any) => {
              if (h && Number(h.amount) > 0 && h.date) {
                if (h.remarks === "Advance Payment") return
                const histKey = h.id || `${h.date}_${h.amount}`
                if (!s.payment_history.some((ex: any) => (ex.id || `${ex.date}_${ex.amount}`) === histKey)) {
                  s.payment_history.push(h)
                }
              }
            })
          }
        } else {
          // ACTIVE PENDING / PARTIAL PAYMENT BILLS
          // Only pending bills are grouped together! Previously completed bills are strictly excluded!
          const key = `pend_${rawName}`

          if (!pendingMap.has(key)) {
            pendingMap.set(key, {
              id: key,
              buyer_name: displayName,
              raw_buyer_name: rawName,
              date: d.date,
              billsCount: 0,
              overallTotal: 0,
              advance: 0,
              bill_ids: [],
              partial_payment: 0,
              payment_date: d.payment_date,
              payment_history: [],
              status: 'Pending',
              remainingBalance: 0,
              totalPaid: 0
            })
          }

          const s = pendingMap.get(key)!
          s.billsCount += 1
          s.overallTotal += billAmount
          s.advance += adv
          s.bill_ids.push(d.id)
          if (new Date(d.date) > new Date(s.date)) {
            s.date = d.date
          }
          if (d.payment_date && (!s.payment_date || new Date(d.payment_date) > new Date(s.payment_date))) {
            s.payment_date = d.payment_date
          }

          if (Array.isArray(d.payment_history) && d.payment_history.length > 0) {
            d.payment_history.forEach((h: any) => {
              if (h && Number(h.amount) > 0 && h.date) {
                if (h.remarks === "Advance Payment") return
                const histKey = h.id || `${h.date}_${h.amount}`
                if (!s.payment_history.some((ex: any) => (ex.id || `${ex.date}_${ex.amount}`) === histKey)) {
                  s.payment_history.push(h)
                }
              }
            })
          }
        }
      })

      // Calculate totals for pending sessions
      const pendingSessions: GroupedSaleSession[] = []
      pendingMap.forEach(s => {
        s.payment_history.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        const historyPaid = s.payment_history.reduce((sum, h) => sum + Number(h.amount || 0), 0)
        const totalReceived = totalReceivedOnBills(s.advance, historyPaid, s.partial_payment)
        s.advance = totalReceived
        s.partial_payment = totalReceived
        s.totalPaid = totalReceived
        s.remainingBalance = Math.max(0, Number((s.overallTotal - s.totalPaid).toFixed(2)))

        if (s.remainingBalance === 0) {
          s.status = 'Completed'
          completedSum += s.overallTotal
        } else {
          s.status = s.totalPaid > 0 ? 'Partial Payment' : 'Pending'
          pendingSum += s.remainingBalance
          activeAdvanceSum += totalReceived
          pendingSessions.push(s as GroupedSaleSession)
        }
      })

      // Calculate totals for completed sessions
      const completedSessions: GroupedSaleSession[] = []
      completedMap.forEach(s => {
        s.payment_history.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        const historyPaid = s.payment_history.reduce((sum, h) => sum + Number(h.amount || 0), 0)
        const actualPaid = historyPaid > 0 ? historyPaid : (s.overallTotal - s.advance)
        const totalReceived = s.overallTotal
        s.advance = totalReceived
        s.partial_payment = actualPaid
        s.totalPaid = s.overallTotal
        s.remainingBalance = 0
        s.status = 'Completed'
        completedSessions.push(s as GroupedSaleSession)
      })

      setOverallPending(pendingSum)
      setOverallCompleted(completedSum)
      setOverallAdvance(activeAdvanceSum)

      setPendingSessions(pendingSessions)
      if (activeTab === 'Pending') {
        setGroupedSessions(pendingSessions)
      } else {
        setGroupedSessions(completedSessions)
      }
    }
  }

  const handleCompletePaymentInitiate = (session: GroupedSaleSession) => {
    setPaymentModal(session)
    setPaymentInputAmount(0)
    setAdvanceInputAmount(session.advance || 0)
    const rawKey = session.raw_buyer_name || session.buyer_name
    setPreviousBalanceInput(oldBalanceByBuyer.get(rawKey) || 0)
    setPaymentRemarksInput("")
    setApplyAdvanceInPayment(0)
  }

  const handleSavePaymentWithHistory = async (isFinalComplete: boolean = false) => {
    // A second tap while saving would record the payment twice
    if (!paymentModal || savingPaymentRef.current) return
    savingPaymentRef.current = true
    setSavingPayment(true)
    const undo: UndoStep[] = []
    try {
      const today = toLocalDateString()
      const rawBuyer = paymentModal.raw_buyer_name || paymentModal.buyer_name
      const existingReceived = Number(paymentModal.advance || 0)
      const typedAdvance = existingReceived > 0 ? 0 : Math.max(0, Number(advanceInputAmount || 0))
      const typedPayment = Math.max(0, Number(paymentInputAmount || 0))
      const appliedAdvance = Math.max(0, Number(applyAdvanceInPayment || 0))
      const overallTotal = Number(paymentModal.overallTotal || 0)

      if (typedPayment <= 0 && appliedAdvance <= 0 && typedAdvance <= 0 && !isFinalComplete) {
        toast.error("Please enter a valid payment amount")
        return
      }

      const { data: buyerOldBalances } = await fetchBuyerOldBalances(rawBuyer)
      const recordedOldBalance = buyerOldBalances.reduce((sum, ob) => sum + Number(ob.remaining_amount || 0), 0)

      const split = splitBuyerPayment({
        billsDue: Math.max(0, Number((overallTotal - existingReceived).toFixed(2))),
        oldBalance: Math.min(Number(previousBalanceInput || 0), recordedOldBalance),
        advanceTyped: typedAdvance,
        advanceApplied: appliedAdvance,
        payment: typedPayment,
        payBillsInFull: isFinalComplete,
      })

      const newRemainingBalance = split.billsDue
      const newTotalPaid = Number((overallTotal - newRemainingBalance).toFixed(2))
      const newStatus: 'Pending' | 'Partial Payment' | 'Completed' =
        newRemainingBalance === 0 ? 'Completed' : (newTotalPaid > 0 ? 'Partial Payment' : 'Pending')

      // Create a single session-level payment transaction entry
      const existingHistory = (paymentModal.payment_history || []).filter((h: any) => h && Number(h.amount) > 0 && h.remarks !== "Advance Payment")
      const totalAppliedAndPaid = Number((split.appliedToBills + split.paymentToBills).toFixed(2))
      const newEntry = {
        id: crypto.randomUUID(),
        date: today,
        amount: totalAppliedAndPaid,
        remainingBalance: newRemainingBalance,
        remarks: split.appliedToBills > 0 && split.paymentToBills === 0
          ? "Advance Applied"
          : (paymentRemarksInput.trim() || undefined)
      }

      const updatedHistory = totalAppliedAndPaid > 0 
        ? [...existingHistory.map((h: any) => ({ id: h.id || crypto.randomUUID(), date: h.date, amount: Number(h.amount), remarks: h.remarks })), newEntry]
        : existingHistory

      const { data: billsBefore, error: billsError } = await supabase
        .from('sales')
        .select('id, total_amount, advance, payment_status, partial_payment, payment_date, payment_history')
        .in('id', paymentModal.bill_ids)
        .order('date', { ascending: true })
        .order('created_at', { ascending: true })
      if (billsError) throw billsError

      billsBefore.forEach(({ id, advance, payment_status, partial_payment, payment_date, payment_history }) => {
        undo.push(() => supabase
          .from('sales')
          .update({ advance, payment_status, partial_payment, payment_date, payment_history })
          .eq('id', id))
      })

      // Update all sales bills in this session as a single unified entity
      const { error: updateError } = await supabase
        .from('sales')
        .update({
          payment_status: newStatus,
          // An advance alone is already in `advance`
          partial_payment: updatedHistory.length > 0 ? newTotalPaid : 0,
          payment_date: today,
          payment_history: updatedHistory
        })
        .in('id', paymentModal.bill_ids)

      if (updateError) throw updateError

      for (const { bill, part } of spreadOverBills(split.advanceToBills, billsBefore)) {
        if (part <= 0) continue
        const { error } = await supabase.from('sales').update({ advance: part }).eq('id', bill.id)
        if (error) throw error
      }

      if (split.oldBalancePaid > 0) {
        await payOldBalances(buyerOldBalances, split.oldBalancePaid, today, paymentRemarksInput.trim() || "Old balance payment", undo)
      }

      const recordAdvance = async (transaction_type: "applied" | "received", amount: number, sale_id: string | null, remarks: string) => {
        const { id } = await recordAdvanceTransaction({
          buyer_name: rawBuyer,
          transaction_type,
          amount,
          transaction_date: today,
          sale_id,
          invoice_number: null,
          remarks,
        })
        undo.push(() => supabase.from('buyer_advance_transactions').delete().eq('id', id))
      }

      if (split.appliedToBills > 0) {
        await recordAdvance("applied", split.appliedToBills, paymentModal.bill_ids[0] || null, APPLIED_IN_PAYMENT_REMARK)
      }
      if (split.newAdvance > 0) {
        await recordAdvance("received", split.newAdvance, null, "Advance received from overpayment")
      }

      const oldBalanceLeft = Number((recordedOldBalance - split.oldBalancePaid).toFixed(2))
      toast.success([
        newStatus === 'Completed' ? "Payment marked as Completed!" : "Payment saved successfully!",
        split.oldBalancePaid > 0 && `₹${formatInr(split.oldBalancePaid)} ${t("paidToOldBalance", lang)}`,
        split.newAdvance > 0 && `₹${formatInr(split.newAdvance)} ${t("savedAsAdvance", lang)}`,
        newStatus === 'Completed' && oldBalanceLeft > 0 && `${t("oldBalanceStillDue", lang)} ₹${formatInr(oldBalanceLeft)}`,
      ].filter(Boolean).join(" "))
      
      const sessionToExport: GroupedSaleSession = { 
        ...paymentModal, 
        advance: newTotalPaid,
        partial_payment: newTotalPaid, 
        payment_date: today, 
        status: newStatus,
        payment_history: updatedHistory
      }

      setPaymentModal(null)
      setPaymentInputAmount(0)
      setAdvanceInputAmount(0)

      if (newStatus === 'Completed') {
        initBillFormatForSession(sessionToExport)
        setExportPromptSession(sessionToExport)
      }
    } catch (err: any) {
      const restored = await runUndo(undo)
      toast.error(restored ? (err.message || "Failed to save payment") : t("paymentPartlySaved", lang))
    } finally {
      savingPaymentRef.current = false
      setSavingPayment(false)
    }
    await loadSessions()
  }

  const initBillFormatForSession = (session: GroupedSaleSession) => {
    const buyerKey = session.raw_buyer_name || session.buyer_name
    setSelectedBillFormat(getBuyerBillFormatPreference(buyerKey))
    setHasSavedBuyerPref(hasBuyerBillFormatPreference(buyerKey))
    setRememberFormatPreference(true)
  }

  const executeBillExportAction = async (
    session: GroupedSaleSession,
    action: 'download' | 'print' | 'whatsapp',
    preloadedBills?: SalesBillBreakdown[]
  ) => {
    const buyerKey = session.raw_buyer_name || session.buyer_name
    if (rememberFormatPreference) {
      setBuyerBillFormatPreference(buyerKey, selectedBillFormat)
      setHasSavedBuyerPref(true)
    }
    if (action === 'whatsapp') {
      await shareSalesWhatsApp(session, lang, preloadedBills, selectedBillFormat)
    } else {
      await generateSalesBillPDF(session, action, lang, preloadedBills, selectedBillFormat)
    }
  }

  const handleSaveEditedPaymentHistory = async (idx: number) => {
    if (!detailsModal) return
    const newAmt = Number(editHistAmount || 0)
    if (newAmt <= 0) return toast.error("Amount must be greater than 0")
    if (!editHistDate) return toast.error("Date is required")

    try {
      const session = detailsModal.session
      const rawHistory = Array.isArray(session.payment_history) ? [...session.payment_history] : []
      rawHistory[idx] = {
        ...rawHistory[idx],
        date: editHistDate,
        amount: newAmt,
      }

      // Sort by date and recalculate running balances
      rawHistory.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      // Advances are kept on the invoices, not in the payment history
      const billsAdvance = detailsModal.bills.reduce((sum, b) => sum + Number(b.advance || 0), 0)
      let cumulative = 0
      const overallTotal = Number(session.overallTotal || 0)
      const recalculatedHistory = rawHistory.map((h) => {
        cumulative += Number(h.amount || 0)
        return {
          ...h,
          remainingBalance: Math.max(0, Number((overallTotal - billsAdvance - cumulative).toFixed(2))),
        }
      })

      const newTotalPaid = Math.min(overallTotal, Number((billsAdvance + cumulative).toFixed(2)))
      const newRemaining = Math.max(0, Number((overallTotal - newTotalPaid).toFixed(2)))
      const newStatus: 'Pending' | 'Partial Payment' | 'Completed' =
        newRemaining === 0 ? 'Completed' : (newTotalPaid > 0 ? 'Partial Payment' : 'Pending')
      const latestDate = recalculatedHistory.length > 0
        ? recalculatedHistory[recalculatedHistory.length - 1].date
        : session.payment_date

      const { error } = await supabase
        .from('sales')
        .update({
          payment_history: recalculatedHistory,
          partial_payment: recalculatedHistory.length > 0 ? newTotalPaid : 0,
          payment_status: newStatus,
          payment_date: latestDate,
        })
        .in('id', session.bill_ids)

      if (error) throw error

      toast.success("Payment history updated!")
      setEditingPaymentHistoryIdx(null)
      setDetailsModal({
        ...detailsModal,
        session: {
          ...session,
          advance: newTotalPaid,
          partial_payment: newTotalPaid,
          status: newStatus,
          payment_date: latestDate,
          payment_history: recalculatedHistory,
        },
      })
      await loadSessions()
    } catch (err: any) {
      toast.error(err.message || "Failed to update payment history")
    }
  }

  const handleDeletePaymentHistory = async (idx: number) => {
    if (!detailsModal) return
    const session = detailsModal.session
    const rawHistory = Array.isArray(session.payment_history) ? [...session.payment_history] : []
    const target = rawHistory[idx]
    if (!target) return
    if (!confirm(`Delete payment entry of ₹${formatInr(target.amount)} on ${formatDate(target.date)}?`)) return

    try {
      rawHistory.splice(idx, 1)
      // Advances are kept on the invoices, not in the payment history
      const billsAdvance = detailsModal.bills.reduce((sum, b) => sum + Number(b.advance || 0), 0)
      let cumulative = 0
      const overallTotal = Number(session.overallTotal || 0)
      const recalculatedHistory = rawHistory.map((h) => {
        cumulative += Number(h.amount || 0)
        return {
          ...h,
          remainingBalance: Math.max(0, Number((overallTotal - billsAdvance - cumulative).toFixed(2))),
        }
      })

      const newTotalPaid = Math.min(overallTotal, Number((billsAdvance + cumulative).toFixed(2)))
      const newRemaining = Math.max(0, Number((overallTotal - newTotalPaid).toFixed(2)))
      const newStatus: 'Pending' | 'Partial Payment' | 'Completed' =
        newRemaining === 0 ? 'Completed' : (newTotalPaid > 0 ? 'Partial Payment' : 'Pending')
      const latestDate = recalculatedHistory.length > 0
        ? recalculatedHistory[recalculatedHistory.length - 1].date
        : null

      const { error } = await supabase
        .from('sales')
        .update({
          payment_history: recalculatedHistory,
          partial_payment: recalculatedHistory.length > 0 ? newTotalPaid : 0,
          payment_status: newStatus,
          payment_date: latestDate,
        })
        .in('id', session.bill_ids)

      if (error) throw error

      toast.success("Payment history entry deleted!")
      if (editingPaymentHistoryIdx === idx) setEditingPaymentHistoryIdx(null)
      setDetailsModal({
        ...detailsModal,
        session: {
          ...session,
          advance: newTotalPaid,
          partial_payment: newTotalPaid,
          status: newStatus,
          payment_date: latestDate,
          payment_history: recalculatedHistory,
        },
      })
      await loadSessions()
    } catch (err: any) {
      toast.error(err.message || "Failed to delete payment history entry")
    }
  }

  const handleViewDetails = async (session: GroupedSaleSession) => {
    try {
      const bills = await fetchSalesBillBreakdowns(session, lang)
      initBillFormatForSession(session)
      // Do not carry an unfinished payment edit over from another buyer
      setEditingPaymentHistoryIdx(null)
      setDetailsModal({ session, bills })
    } catch (err: any) {
      toast.error("Failed to load details")
    }
  }

  const handleEditInvoiceInitiate = (bill: SalesBillBreakdown) => {
    setEditingInvoice(bill)
    setEditInvoiceDate(bill.date)
    setEditInvoiceVehicleNumber(bill.vehicleNumber || "")
    setEditInvoiceDriverName(bill.driverName || "")
    setEditInvoiceDriverPhone(bill.driverPhone || "")
    setEditInvoiceRemarks(bill.remarks || "")
    setEditInvoiceAdvance(bill.advance || 0)
    setEditInvoicePartialPayment(sumPaid(paidEntries(bill.payment_history)))
    setEditInvoiceItems(bill.items.map(item => ({ ...item })))
    setEditInvoiceAdditionalExpenses(Array.isArray(bill.additionalExpenses) ? bill.additionalExpenses.map(e => ({ name: e.name, amount: Number(e.amount || 0) })) : [])
  }

  const handleEditInvoiceItemChange = (index: number, field: 'quantity' | 'rate', value: number) => {
    setEditInvoiceItems(prev => {
      const copy = [...prev]
      copy[index] = { ...copy[index], [field]: value }
      copy[index].total = Number((copy[index].quantity * copy[index].rate).toFixed(2))
      return copy
    })
  }

  const handleAddEditInvoiceExpense = () => {
    setEditInvoiceAdditionalExpenses(prev => [...prev, { name: "", amount: 0 }])
  }

  const handleEditInvoiceExpenseChange = (index: number, field: 'name' | 'amount', value: any) => {
    setEditInvoiceAdditionalExpenses(prev => {
      const copy = [...prev]
      if (field === 'amount') {
        copy[index] = { ...copy[index], amount: Math.max(0, Number(value) || 0) }
      } else {
        copy[index] = { ...copy[index], name: value }
      }
      return copy
    })
  }

  const handleRemoveEditInvoiceExpense = (index: number) => {
    setEditInvoiceAdditionalExpenses(prev => prev.filter((_, i) => i !== index))
  }

  const handleSaveEditedInvoice = async () => {
    if (!editingInvoice) return
    if (editInvoiceVehicleNumber.trim() && !isValidVehicleNumber(editInvoiceVehicleNumber)) {
      return toast.error("Please enter a valid Vehicle Number (e.g. AP 27 TX 3987)")
    }
    if (editInvoiceDriverName.trim() && !isValidDriverName(editInvoiceDriverName)) {
      return toast.error("Please enter a valid Driver Name (letters, spaces, and common characters)")
    }
    if (editInvoiceDriverPhone.trim() && !isValidDriverPhone(editInvoiceDriverPhone)) {
      return toast.error("Driver Phone Number must be exactly 10 digits")
    }

    for (const exp of editInvoiceAdditionalExpenses) {
      if (Number(exp.amount) < 0) {
        return toast.error("Expense amount cannot be negative")
      }
    }

    try {
      const itemsTotal = editInvoiceItems.reduce((sum, item) => sum + item.total, 0)
      const itemsJson = editInvoiceItems.reduce((acc, curr) => ({
        ...acc,
        [curr.name]: curr
      }), {})

      const formattedExpenses = editInvoiceAdditionalExpenses
        .filter(e => e.name.trim() || Number(e.amount) > 0)
        .map(e => ({ name: e.name.trim() || 'Expense', amount: Number(e.amount) || 0 }))
      const expensesTotal = formattedExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0)
      const totalAmount = Number((itemsTotal + expensesTotal).toFixed(2))

      const advVal = Number(editInvoiceAdvance || 0)
      const formattedVehicle = editInvoiceVehicleNumber.trim() ? formatVehicleNumber(editInvoiceVehicleNumber) : null

      const invoiceId = editingInvoice.id!
      const { data: sale, error: saleError } = await supabase.from('sales').select('*').eq('id', invoiceId).single()
      if (saleError) throw saleError
      const shared = await findSharedInvoices(sale, sale.buyer_name)

      // Payments cover all of the buyer's pending invoices, so a change goes to each one that holds them
      const newPaid = Math.max(0, Number(editInvoicePartialPayment || 0))
      const oldPaid = sumPaid(paidEntries(sale.payment_history))
      const others = await fetchInvoicesById((detailsModal?.session.bill_ids || []).filter(id => id !== invoiceId))
      const group = [{ ...sale, total_amount: totalAmount, advance: advVal }, ...others]
      const { total, history } = groupFigures(group)
      const advances = group.reduce((sum, i) => sum + Number(i.advance || 0), 0)
      const balance = Number((total - advances - sumPaid(history) - (newPaid - oldPaid)).toFixed(2))
      if (newPaid > oldPaid && balance < 0) return toast.error(t("paidMoreThanDue", lang))

      const change = newPaid === oldPaid
        ? null
        : changePaidTotal(sale.payment_history || [], newPaid, toLocalDateString(), balance)
      if (newPaid !== oldPaid && !change) return toast.error(t("paidIsUsedAdvance", lang))
      const payment_history = change ? change.apply(sale.payment_history) : (sale.payment_history || [])

      const edited = {
        id: invoiceId,
        total_amount: totalAmount,
        advance: advVal,
        payment_status: sale.payment_status,
        partial_payment: newPaid > 0 ? Number((advVal + newPaid).toFixed(2)) : 0,
        payment_history,
      }
      const { status, reopen } = planInvoiceEdit(
        sale, edited, change ? shared.map(i => ({ ...i, payment_history: change.apply(i.payment_history) })) : shared, false)

      const updatePayload: any = {
        date: editInvoiceDate,
        vehicle_number: formattedVehicle,
        driver_name: editInvoiceDriverName.trim() || null,
        driver_phone: editInvoiceDriverPhone.trim().replace(/\D/g, '') || null,
        total_amount: totalAmount,
        advance: advVal,
        remarks: editInvoiceRemarks,
        partial_payment: edited.partial_payment,
        payment_status: status,
        payment_history,
        items: {
          ...itemsJson,
          ...(formattedExpenses.length > 0 ? { _additional_expenses: formattedExpenses } : {})
        },
        additional_expenses: formattedExpenses
      }

      let { error } = await supabase
        .from('sales')
        .update(updatePayload)
        .eq('id', editingInvoice.id)

      if (error && (error.message?.includes('additional_expenses') || error.code === 'PGRST204')) {
        delete updatePayload.additional_expenses
        const retry = await supabase.from('sales').update(updatePayload).eq('id', editingInvoice.id)
        error = retry.error
      }

      if (error) throw error

      if (change) {
        for (const other of shared) {
          const { error: sharedError } = await supabase
            .from('sales')
            .update({ payment_history: change.apply(other.payment_history) })
            .eq('id', other.id)
          if (sharedError) throw sharedError
        }
      }
      await reopenInvoices(reopen)
      await closePaidInvoices(sale.buyer_name)

      toast.success("Sales Invoice updated successfully!")
      setEditingInvoice(null)
      await loadSessions()
      if (detailsModal) await refreshDetails(detailsModal.session, detailsModal.session.bill_ids)
    } catch (err: any) {
      toast.error(err.message || "Failed to update invoice")
    }
  }

  /** Shows the open details window again with the saved amounts */
  const refreshDetails = async (session: GroupedSaleSession, billIds: string[]) => {
    const invoices = await fetchInvoicesById(billIds)
    const { total, received, due, history } = groupFigures(invoices)
    const updatedSession: GroupedSaleSession = {
      ...session,
      bill_ids: billIds,
      billsCount: billIds.length,
      overallTotal: total,
      advance: Math.min(total, received),
      partial_payment: Math.min(total, received),
      status: invoices.every(i => i.payment_status === 'Completed') || (due === 0 && received > 0)
        ? 'Completed'
        : (received > 0 ? 'Partial Payment' : 'Pending'),
      payment_history: history.map(h => ({ ...h, remarks: h.remarks ?? undefined })),
    }
    const bills = await fetchSalesBillBreakdowns(updatedSession, lang)
    setDetailsModal({ session: updatedSession, bills })
  }

  const handleConfirmDeleteSalesBill = async () => {
    if (!deletingSalesBill?.id) return
    const billId = deletingSalesBill.id
    setDeletingSalesBill(null)

    try {
      const { returnedAdvance } = await deleteSalesInvoice(billId, detailsModal?.session.buyer_name)
      toast.success(returnedAdvance > 0
        ? `Invoice moved to Recycle Bin! ₹${formatInr(returnedAdvance)} ${t("advanceReturned", lang)}`
        : "Invoice moved to Recycle Bin!")

      await loadSessions()

      if (detailsModal) {
        const remainingBillIds = detailsModal.session.bill_ids.filter(id => id !== billId)
        if (remainingBillIds.length === 0) setDetailsModal(null)
        else await refreshDetails(detailsModal.session, remainingBillIds)
      }
    } catch (err: any) {
      toast.error(err instanceof PartlySavedError ? t("changePartlySaved", lang) : (err.message || "Failed to delete invoice"))
    }
  }

  const filteredSessions = groupedSessions.filter(s => 
    [s.buyer_name, s.raw_buyer_name || ''].some(name => name.toLowerCase().includes(searchQuery.toLowerCase()))
  )

  const oldBalanceByBuyer = new Map<string, number>()
  oldBalancesList.forEach(ob => {
    oldBalanceByBuyer.set(ob.buyer_name, Number(((oldBalanceByBuyer.get(ob.buyer_name) || 0) + Number(ob.remaining_amount || 0)).toFixed(2)))
  })

  const advanceSummaryByBuyer = (() => {
    const map = new Map<string, { buyer_name: string; txs: BuyerAdvanceTransaction[]; latestReceivedDate: string | null }>()
    advanceTransactions.forEach(tx => {
      if (!map.has(tx.buyer_name)) {
        map.set(tx.buyer_name, { buyer_name: tx.buyer_name, txs: [], latestReceivedDate: null })
      }
      const entry = map.get(tx.buyer_name)!
      entry.txs.push(tx)
      if (tx.transaction_type === "received") {
        if (!entry.latestReceivedDate || new Date(tx.transaction_date) > new Date(entry.latestReceivedDate)) {
          entry.latestReceivedDate = tx.transaction_date
        }
      }
    })
    return Array.from(map.values()).map(item => ({
      buyer_name: item.buyer_name,
      availableAdvance: computeAvailableAdvance(item.txs),
      latestReceivedDate: item.latestReceivedDate,
    })).filter(i => i.availableAdvance > 0)
  })()

  const handleSaveStandaloneAdvance = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!advBuyerName.trim()) return toast.error("Please select a buyer")
    if (Number(advAmountInput) <= 0) return toast.error("Advance amount must be greater than 0")
    try {
      await recordAdvanceTransaction({
        buyer_name: advBuyerName.trim(),
        transaction_type: "received",
        amount: Number(advAmountInput),
        transaction_date: advDateInput,
        sale_id: null,
        invoice_number: null,
        remarks: advRemarksInput.trim() || "Advance received",
      })
      toast.success("Advance recorded successfully!")
      setRecordAdvanceModalOpen(false)
      setAdvBuyerName("")
      setAdvAmountInput(0)
      setAdvRemarksInput("")
      await loadSessions()
    } catch (err: any) {
      toast.error(err.message || "Failed to record advance")
    }
  }

  const handleSaveOldBalance = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!obBuyerName.trim()) return toast.error("Please select a buyer")
    if (Number(obAmountInput) < 0 || Number(obPayInput) < 0) return toast.error("Amounts cannot be negative")
    try {
      const today = obDateInput || toLocalDateString()
      if (editingOldBalance) {
        const newOrig = Number(obAmountInput)
        const addPay = Number(obPayInput || 0)
        const newPaid = Number((Number(editingOldBalance.paid_amount || 0) + addPay).toFixed(2))
        const newRem = Math.max(0, Number((newOrig - newPaid).toFixed(2)))
        const newStatus: "Pending" | "Partial Payment" | "Completed" =
          newRem === 0 ? "Completed" : (newPaid > 0 ? "Partial Payment" : "Pending")
        const hist: OldBalanceHistoryEntry[] = Array.isArray(editingOldBalance.history) ? [...editingOldBalance.history] : []
        if (newOrig !== Number(editingOldBalance.original_amount)) {
          hist.push({
            id: crypto.randomUUID(),
            date: today,
            action: "Edited",
            amount: newOrig,
            remaining: newRem,
            remarks: obRemarksInput.trim() || "Old balance updated",
          })
        }
        if (addPay > 0) {
          hist.push({
            id: crypto.randomUUID(),
            date: today,
            action: "Payment",
            amount: addPay,
            remaining: newRem,
            remarks: obRemarksInput.trim() || "Old balance payment",
          })
        }
        const { error } = await supabase
          .from("buyer_old_balances")
          .update({
            original_amount: newOrig,
            paid_amount: newPaid,
            remaining_amount: newRem,
            status: newStatus,
            remarks: obRemarksInput.trim() || editingOldBalance.remarks,
            history: hist,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingOldBalance.id)
        if (error) throw error
        toast.success("Old balance updated!")
      } else {
        const orig = Number(obAmountInput)
        if (orig <= 0) return toast.error("Old balance amount must be greater than 0")
        const hist: OldBalanceHistoryEntry[] = [{
          id: crypto.randomUUID(),
          date: today,
          action: "Added",
          amount: orig,
          remaining: orig,
          remarks: obRemarksInput.trim() || "Old balance added",
        }]
        const { error } = await supabase
          .from("buyer_old_balances")
          .insert([{
            buyer_name: obBuyerName.trim(),
            original_amount: orig,
            paid_amount: 0,
            remaining_amount: orig,
            status: "Pending",
            entry_date: today,
            remarks: obRemarksInput.trim() || null,
            history: hist,
          }])
        if (error) throw error
        toast.success("Old balance added!")
      }
      setOldBalanceModalOpen(false)
      setEditingOldBalance(null)
      setObBuyerName("")
      setObAmountInput(0)
      setObPayInput(0)
      setObRemarksInput("")
      await loadSessions()
    } catch (err: any) {
      toast.error(err.message || "Failed to save old balance")
    }
  }

  const handleDeleteOldBalance = async (ob: BuyerOldBalance) => {
    if (!confirm(`Delete old balance entry for "${ob.buyer_name}" (₹${formatInr(ob.remaining_amount)})?`)) return
    try {
      const { error } = await supabase.from("buyer_old_balances").delete().eq("id", ob.id)
      if (error) throw error
      toast.success("Old balance deleted!")
      if (editingOldBalance?.id === ob.id) {
        setEditingOldBalance(null)
        setObBuyerName("")
        setObAmountInput(0)
        setObPayInput(0)
        setObRemarksInput("")
      }
      await loadSessions()
    } catch (err: any) {
      toast.error(err.message || "Failed to delete old balance")
    }
  }

  const handleDeleteAdvanceTx = async (tx: BuyerAdvanceTransaction) => {
    if (!confirm(`Delete advance transaction for "${tx.buyer_name}" (₹${formatInr(tx.amount)})?`)) return
    try {
      const { error } = await supabase.from("buyer_advance_transactions").delete().eq("id", tx.id)
      if (error) throw error
      toast.success("Advance transaction deleted!")
      await loadSessions()
    } catch (err: any) {
      toast.error(err.message || "Failed to delete advance transaction")
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="text-2xl font-bold">{t("salesPayments", lang)}</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setBuyerSummaryOpen(true)}
            className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold border transition-colors"
          >
            {t("buyerSummary", lang)}
          </button>
          <button
            onClick={() => {
              setEditingOldBalance(null)
              setObBuyerName("")
              setObAmountInput(0)
              setObPayInput(0)
              setObRemarksInput("")
              setOldBalanceModalOpen(true)
            }}
            className="px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-800 rounded-lg text-xs font-semibold border border-amber-200 flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> {t("addOldBalance", lang)}
          </button>
          <button
            onClick={() => {
              setAdvBuyerName("")
              setAdvAmountInput(0)
              setAdvRemarksInput("")
              setRecordAdvanceModalOpen(true)
            }}
            className="px-3 py-2 bg-purple-100 hover:bg-purple-200 text-purple-800 rounded-lg text-xs font-semibold border border-purple-200 flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> {t("recordAdvance", lang)}
          </button>
        </div>
      </div>

      {ledgerTableMissing && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-xl text-xs">
          Advance & Old Balance database tables (`buyer_advance_transactions`, `buyer_old_balances`) are not yet created in Supabase. Run the migration in `supabase/migrations/20261206_advance_and_old_balance.sql` to enable persistent Advance Payments & Old Balance tracking.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-card p-4 md:p-6 rounded-xl border shadow-sm flex items-center space-x-4">
          <div className="p-3 rounded-lg bg-orange-100 dark:bg-orange-950">
            <Clock className="w-6 h-6 text-orange-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {lang === 'te' ? "మొత్తం పెండింగ్ అమౌంట్" : "Overall Pending Amount"}
            </p>
            <h3 className="text-2xl font-bold text-foreground mt-1">
              ₹{formatInr(overallPending)}
            </h3>
          </div>
        </div>

        <div className="bg-card p-4 md:p-6 rounded-xl border shadow-sm flex items-center space-x-4">
          <div className="p-3 rounded-lg bg-green-100 dark:bg-green-950">
            <CheckCircle2 className="w-6 h-6 text-green-500" />
          </div>
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {lang === 'te' ? "మొత్తం పూర్తయిన అమౌంట్" : "Overall Completed Amount"}
            </p>
            <h3 className="text-2xl font-bold text-foreground mt-1">
              ₹{formatInr(overallCompleted)}
            </h3>
          </div>
        </div>

        <div className="bg-card p-4 md:p-6 rounded-xl border shadow-sm flex items-center space-x-4">
          <div className="p-3 rounded-lg bg-purple-100 dark:bg-purple-950">
            <Wallet className="w-6 h-6 text-purple-600" />
          </div>
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {lang === 'te' ? "మొత్తం ఆడ్వాన్స్" : "Overall Advance Received"}
            </p>
            <h3 className="text-2xl font-bold text-foreground mt-1">
              ₹{formatInr(overallAdvance)}
            </h3>
          </div>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 border-b pb-4">
        <div className="grid grid-cols-3 md:flex gap-2">
          <button
            onClick={() => setActiveTab('Pending')}
            className={`px-1 md:px-5 py-2.5 rounded-lg font-medium text-xs md:text-sm flex max-md:flex-col max-md:gap-1 items-center transition-colors ${
              activeTab === 'Pending' 
                ? 'bg-orange-100 text-orange-700' 
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <Clock className="w-4 h-4 md:mr-2" /> {t("pendingPayments", lang)}
          </button>
          <button
            onClick={() => setActiveTab('Completed')}
            className={`px-1 md:px-5 py-2.5 rounded-lg font-medium text-xs md:text-sm flex max-md:flex-col max-md:gap-1 items-center transition-colors ${
              activeTab === 'Completed' 
                ? 'bg-green-100 text-green-700' 
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 md:mr-2" /> {t("completedPayments", lang)}
          </button>
          <button
            onClick={() => setActiveTab('Advance')}
            className={`px-1 md:px-5 py-2.5 rounded-lg font-medium text-xs md:text-sm flex max-md:flex-col max-md:gap-1 items-center transition-colors ${
              activeTab === 'Advance' 
                ? 'bg-purple-100 text-purple-700' 
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            <Wallet className="w-4 h-4 md:mr-2" /> {t("advancePayments", lang)}
          </button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <input 
            type="text" 
            placeholder={t("searchBuyer", lang)} 
            className="pl-9 pr-4 py-2 border rounded-lg text-sm w-full md:w-64"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {activeTab === 'Advance' ? (
        <div className="space-y-6">
          {/* Available Advance by Buyer */}
          <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center bg-purple-50/50">
              <h2 className="font-bold text-base text-purple-900">{t("availableAdvance", lang)}</h2>
            </div>
            <div className="overflow-x-auto md:p-4">
              <table className="phone-cards w-full text-sm text-left">
                <thead className="bg-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">S.No.</th>
                    <th className="px-4 py-3 font-semibold">{t("addBuyer", lang).replace("New ", "")}</th>
                    <th className="px-4 py-3 font-semibold text-right">{t("advanceAmount", lang)}</th>
                    <th className="px-4 py-3 font-semibold">{t("advanceReceivedDate", lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {advanceSummaryByBuyer.filter(b => b.buyer_name.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">No available advance balances.</td></tr>
                  ) : (
                    advanceSummaryByBuyer
                      .filter(b => b.buyer_name.toLowerCase().includes(searchQuery.toLowerCase()))
                      .map((item, idx) => (
                        <tr key={item.buyer_name} className="border-b hover:bg-muted/10">
                          <td data-cell="no" className="px-4 py-3 text-muted-foreground">{idx + 1}</td>
                          <td data-cell="title" className="px-4 py-3 font-semibold text-primary">{item.buyer_name}</td>
                          <td data-label={t("advanceAmount", lang)} className="px-4 py-3 text-right font-bold text-purple-700">₹{formatInr(item.availableAdvance)}</td>
                          <td data-label={t("advanceReceivedDate", lang)} className="px-4 py-3">{item.latestReceivedDate ? formatDate(item.latestReceivedDate) : "-"}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Advance Transaction History */}
          <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
            <div className="p-4 border-b bg-muted/20">
              <h2 className="font-bold text-base">{t("advanceHistory", lang)}</h2>
            </div>
            <div className="overflow-x-auto md:p-4">
              <table className="phone-cards w-full text-sm text-left">
                <thead className="bg-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">S.No.</th>
                    <th className="px-4 py-3 font-semibold">{t("addBuyer", lang).replace("New ", "")}</th>
                    <th className="px-4 py-3 font-semibold">{t("type", lang)}</th>
                    <th className="px-4 py-3 font-semibold text-right">{t("amount", lang)}</th>
                    <th className="px-4 py-3 font-semibold">{t("date", lang)}</th>
                    <th className="px-4 py-3 font-semibold">{t("remarks", lang)}</th>
                    <th className="px-4 py-3 font-semibold text-right">{t("actions", lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {advanceTransactions.filter(tx => tx.buyer_name.toLowerCase().includes(searchQuery.toLowerCase())).length === 0 ? (
                    <tr><td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">No advance transactions found.</td></tr>
                  ) : (
                    advanceTransactions
                      .filter(tx => tx.buyer_name.toLowerCase().includes(searchQuery.toLowerCase()))
                      .map((tx, idx) => (
                        <tr key={tx.id} className="border-b hover:bg-muted/10">
                          <td data-cell="no" className="px-4 py-3 text-muted-foreground">{idx + 1}</td>
                          <td data-cell="title" className="px-4 py-3 font-semibold">{tx.buyer_name}</td>
                          <td data-label={t("type", lang)} className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              tx.transaction_type === "received" ? "bg-purple-100 text-purple-700" :
                              tx.transaction_type === "applied" ? "bg-blue-100 text-blue-700" :
                              "bg-amber-100 text-amber-700"
                            }`}>
                              {tx.transaction_type}
                            </span>
                          </td>
                          <td data-label={t("amount", lang)} className="px-4 py-3 text-right font-bold">₹{formatInr(tx.amount)}</td>
                          <td data-label={t("date", lang)} className="px-4 py-3">{formatDate(tx.transaction_date)}</td>
                          <td data-label={t("remarks", lang)} className="px-4 py-3 text-xs text-muted-foreground">
                            {tx.transaction_type !== "received" && tx.invoice_number ? `#${tx.invoice_number} • ` : ""}
                            {tx.remarks || "-"}
                          </td>
                          <td data-cell="actions" className="px-4 py-3 text-right">
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => handleDeleteAdvanceTx(tx)}
                                className="text-red-600 hover:text-red-800 text-xs font-semibold px-2 py-1 rounded hover:bg-red-50"
                              >
                                {t("delete", lang)}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
      <div className="bg-card border rounded-xl shadow-sm overflow-hidden md:min-h-[500px]">
        <div className="overflow-x-auto md:p-4">
          <table className="phone-cards w-full text-sm text-left">
            <thead className="bg-muted">
              <tr>
                <th className="px-4 py-3 font-semibold w-16">S.No.</th>
                <th className="px-4 py-3 font-semibold">{t("addBuyer", lang).replace("New ", "")}</th>
                <th className="px-4 py-3 font-semibold text-center">{t("invoiceCount", lang)}</th>
                <th className="px-4 py-3 font-semibold">{t("latestDate", lang)}</th>
                <th className="px-4 py-3 font-semibold text-right">{t("oldBalance", lang)}</th>
                <th className="px-4 py-3 font-semibold text-right">{t("overallAmount", lang)}</th>
                <th className="px-4 py-3 font-semibold text-right">{t("totalDue", lang)}</th>
                <th className="px-4 py-3 font-semibold text-center">{t("status", lang)}</th>
                <th className="px-4 py-3 font-semibold text-right">{t("actions", lang)}</th>
              </tr>
            </thead>
            <tbody>
              {filteredSessions.length === 0 ? (
                <tr><td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">No {activeTab.toLowerCase()} payments found.</td></tr>
              ) : (
                filteredSessions.map((session, index) => {
                  const rawKey = session.raw_buyer_name || session.buyer_name
                  const obVal = activeTab === 'Pending' ? (oldBalanceByBuyer.get(rawKey) || 0) : 0
                  const currentRem = activeTab === 'Pending' ? Math.max(0, Number((session.overallTotal - (session.advance || 0)).toFixed(2))) : 0
                  const totalDue = Number((obVal + currentRem).toFixed(2))
                  return (
                  <tr key={session.id} className="border-b hover:bg-muted/10 transition-colors">
                    <td data-cell="no" className="px-4 py-4 text-muted-foreground">{index + 1}</td>
                    <td data-cell="title" className="px-4 py-4 font-semibold text-primary">{session.buyer_name}</td>
                    <td data-label={t("invoiceCount", lang)} className="px-4 py-4 text-center">
                      <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold">{session.billsCount}</span>
                    </td>
                    <td data-label={t("latestDate", lang)} className="px-4 py-4">{formatDate(session.date)}</td>
                    <td data-label={t("oldBalance", lang)} className="px-4 py-4 text-right font-semibold text-amber-700">
                      ₹{formatInr(obVal)}
                    </td>
                    <td data-label={t("overallAmount", lang)} className="px-4 py-4 text-right font-bold text-[15px]">₹{formatInr(session.overallTotal)}</td>
                    <td data-label={t("totalDue", lang)} className="px-4 py-4 text-right font-bold text-red-600">₹{formatInr(activeTab === 'Pending' ? totalDue : 0)}</td>
                    <td data-label={t("status", lang)} className="px-4 py-4 text-center">
                      {session.status === 'Completed' ? (
                        <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-xs font-semibold">Completed</span>
                      ) : session.status === 'Partial Payment' ? (
                        <span className="bg-orange-100 text-orange-700 px-3 py-1 rounded-full text-xs font-semibold">Partial Payment</span>
                      ) : (
                        <span className="bg-amber-100 text-amber-700 px-3 py-1 rounded-full text-xs font-semibold">Pending</span>
                      )}
                    </td>
                    <td data-cell="actions" className="px-4 py-4">
                      <div className="flex items-center justify-end gap-2">
                        {session.status !== 'Completed' && session.billsCount >= 2 && (
                          <button 
                            onClick={() => {
                              initBillFormatForSession(session)
                              setSalesGroupExportPrompt({
                                session,
                                label: lang === 'te' ? "కంబైన్డ్ ఇన్వాయిస్" : "Combined Invoice"
                              })
                            }}
                            className="bg-purple-100 hover:bg-purple-200 text-purple-700 px-3 py-1.5 rounded flex items-center text-xs font-semibold shadow-sm transition-colors"
                          >
                            {lang === 'te' ? "కంబైన్డ్ బిల్లు" : "Combined Bill"}
                          </button>
                        )}

                        <button 
                          onClick={() => handleViewDetails(session)} 
                          className="text-slate-600 hover:bg-slate-100 px-3 py-1.5 rounded flex items-center text-xs font-medium"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1" /> {t("viewDetails", lang)}
                        </button>

                        {session.status !== 'Completed' && (
                          <button 
                            onClick={() => handleCompletePaymentInitiate(session)} 
                            className="bg-primary hover:bg-primary/90 text-primary-foreground px-3 py-1.5 rounded shadow-sm flex items-center text-xs font-medium ml-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> {t("receivePayment", lang)}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Details Modal */}
      {detailsModal && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-2xl modal-height overflow-y-auto rounded-2xl shadow-xl flex flex-col">
            <div className="p-5 border-b flex justify-between items-center sticky top-0 bg-background z-10">
              <div>
                <h2 className="text-xl font-bold">Session Details</h2>
                <p className="text-sm text-muted-foreground">
                  {detailsModal.session.buyer_name}
                  {buyerMobileMap.get(detailsModal.session.buyer_name) ? ` • Phone: ${buyerMobileMap.get(detailsModal.session.buyer_name)}` : ''} 
                  • {formatDate(detailsModal.session.date)}
                </p>
              </div>
              <div className="text-right">
                <div className="text-sm text-muted-foreground">Overall Amount</div>
                <div className="text-2xl font-bold text-primary">₹{formatInr(detailsModal.session.overallTotal)}</div>
              </div>
            </div>
            
            <div className="p-4 md:p-6 space-y-6 bg-slate-50 flex-1">
              <div className="space-y-4">
                {detailsModal.bills.map((bill, index) => (
                  <div key={index} className="bg-card border rounded-lg overflow-hidden shadow-sm">
                    <div className="bg-slate-100 px-4 py-2 border-b flex flex-wrap sm:flex-nowrap justify-between items-center gap-x-2 gap-y-1 font-semibold">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span>Invoice {index + 1} {bill.invoiceNumber ? `(#${bill.invoiceNumber})` : ''} {bill.vehicleNumber ? `• Vehicle: ${bill.vehicleNumber}` : ''} • Date: {formatDate(bill.date || detailsModal.session.date)}</span>
                          {detailsModal.session.status !== 'Completed' && (
                            <button
                              onClick={() => handleEditInvoiceInitiate(bill)}
                              className="text-blue-600 hover:text-blue-800 text-xs px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors font-bold flex items-center gap-1"
                            >
                              <Edit2 className="w-3 h-3" /> Edit
                            </button>
                          )}
                          {isOwner && (
                            <button
                              onClick={() => setDeletingSalesBill(bill)}
                              className="text-red-600 hover:text-red-800 text-xs px-2.5 py-1 rounded bg-red-50 hover:bg-red-100 border border-red-200 transition-colors font-bold flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground font-normal mt-0.5">
                          Driver: <span className="font-semibold text-slate-700">{bill.driverName || '-'}</span>
                          <span className="mx-2">•</span>
                          Driver Phone: <span className="font-semibold text-slate-700">{bill.driverPhone || '-'}</span>
                        </div>
                      </div>
                      <span>₹{formatInr(bill.grandTotal)}</span>
                    </div>
                    <div className="p-4 space-y-3">
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-muted-foreground border-b text-left">
                            <tr>
                              <th className="max-sm:hidden pb-2 w-12">S.No.</th>
                              <th className="pb-2">Item</th>
                              <th className="pb-2 pl-2 text-center">Qty</th>
                              <th className="pb-2 pl-2 text-right">Rate</th>
                              <th className="pb-2 pl-2 text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {bill.items.filter(i => i.quantity > 0).map((item, i) => (
                              <tr key={i}>
                                <td className="max-sm:hidden py-2 text-muted-foreground">{i + 1}</td>
                                <td className="py-2">{item.name}</td>
                                <td className="py-2 pl-2 text-center">{formatQuantity(item.name, item.quantity, (item as any).unit)}</td>
                                <td className="py-2 pl-2 text-right">₹{item.rate}</td>
                                <td className="py-2 pl-2 text-right font-medium">₹{formatInr(item.total)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Additional Expenses in Details */}
                      {Array.isArray(bill.additionalExpenses) && bill.additionalExpenses.length > 0 && (
                        <div className="border-t pt-3 bg-slate-50 p-3 rounded-lg space-y-2">
                          <div className="flex justify-between items-center text-xs font-semibold text-muted-foreground">
                            <span>{t("itemsTotal", lang)}:</span>
                            <span className="font-bold text-slate-700">₹{formatInr(bill.itemsTotal || bill.items.reduce((s, i) => s + i.total, 0))}</span>
                          </div>
                          
                          <div className="space-y-1">
                            <span className="text-xs font-bold text-purple-700 block uppercase tracking-wider">{t("additionalExpenses", lang)}</span>
                            {bill.additionalExpenses.map((exp, expIdx) => (
                              <div key={expIdx} className="flex justify-between text-xs text-slate-600 pl-2">
                                <span>• {exp.name}</span>
                                <span className="font-medium">₹{formatInr(exp.amount)}</span>
                              </div>
                            ))}
                          </div>

                          <div className="border-t pt-1.5 flex justify-between items-center text-xs font-bold text-slate-700">
                            <span>{t("additionalExpensesTotal", lang)}:</span>
                            <span className="text-purple-700">+ ₹{formatInr(bill.additionalExpensesTotal || 0)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* Session Payment Summary & Payment History */}
                {(() => {
                  const rawKey = detailsModal.session.raw_buyer_name || detailsModal.session.buyer_name
                  const buyerAvailAdv = detailsModal.session.status !== 'Completed'
                    ? computeAvailableAdvance(advanceTransactions.filter(tx => tx.buyer_name === rawKey))
                    : 0
                  const oldBal = detailsModal.session.status !== 'Completed'
                    ? (oldBalanceByBuyer.get(rawKey) || 0)
                    : 0
                  const recordedAdv = Number(detailsModal.session.advance || 0)
                  const grandTotal = Number(detailsModal.session.overallTotal || 0)
                  const totalAdv = recordedAdv > 0 ? recordedAdv : Math.min(buyerAvailAdv, grandTotal)
                  const balance = Math.max(0, Number((grandTotal + oldBal - totalAdv).toFixed(2)))
                  const status = detailsModal.session.status

                  return (
                    <div className="bg-card border rounded-lg overflow-hidden shadow-sm p-4 space-y-4">
                      <div className="flex justify-between items-center border-b pb-2">
                        <h3 className="font-bold text-sm text-foreground uppercase tracking-wider">
                          {lang === 'te' ? "చెల్లింపు సారాంశం" : "Payment Summary"}
                        </h3>
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          status === 'Completed' ? 'bg-green-100 text-green-700' :
                          status === 'Partial Payment' ? 'bg-orange-100 text-orange-700' :
                          'bg-amber-100 text-amber-700'
                        }`}>
                          {status}
                        </span>
                      </div>

                      <div className={`grid grid-cols-2 ${oldBal > 0 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-3 text-center`}>
                        <div className="bg-slate-50 p-2.5 rounded-lg border">
                          <span className="text-xs text-muted-foreground block">{t("overallTotal", lang)}</span>
                          <span className="font-bold text-sm text-foreground">₹{formatInr(grandTotal)}</span>
                        </div>
                        {oldBal > 0 && (
                          <div className="bg-amber-50 p-2.5 rounded-lg border border-amber-200">
                            <span className="text-xs text-amber-800 block">{t("previousBalance", lang)}</span>
                            <span className="font-bold text-sm text-amber-700">₹{formatInr(oldBal)}</span>
                          </div>
                        )}
                        <div className="bg-slate-50 p-2.5 rounded-lg border">
                          <span className="text-xs text-muted-foreground block">{t("advance", lang)}</span>
                          <span className="font-bold text-sm text-purple-600">₹{formatInr(totalAdv)}</span>
                        </div>
                        <div className="bg-slate-50 p-2.5 rounded-lg border">
                          <span className="text-xs text-muted-foreground block">{t("amountPaid", lang)}</span>
                          <span className="font-bold text-sm text-green-600">₹{formatInr(totalAdv)}</span>
                        </div>
                        <div className="bg-slate-50 p-2.5 rounded-lg border">
                          <span className="text-xs text-muted-foreground block">{t("balanceAmount", lang)}</span>
                          <span className={`font-bold text-sm ${balance > 0 ? 'text-red-600' : 'text-green-600'}`}>
                            ₹{formatInr(balance)}
                          </span>
                        </div>
                      </div>

                      {/* Session Payment History Table */}
                      {Array.isArray(detailsModal.session.payment_history) && detailsModal.session.payment_history.length > 0 && (
                        <div className="space-y-2 border-t pt-3">
                          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">{t("paymentHistorySection", lang)}</h4>
                          <div className="border rounded-lg overflow-hidden text-xs bg-background">
                            <table className="phone-cards w-full text-left">
                              <thead className="bg-slate-100 font-semibold text-slate-600">
                                <tr>
                                  <th className="p-2 w-12">#</th>
                                  <th className="p-2">Date</th>
                                  <th className="p-2 text-right">Amount Paid</th>
                                  <th className="p-2 text-right">Running Balance</th>
                                  <th className="p-2 text-right">Actions</th>
                                </tr>
                              </thead>
                              <tbody>
                                {detailsModal.session.payment_history.map((h, hIdx) => (
                                  <tr key={hIdx} className="border-t">
                                    <td data-cell="no" className="p-2 text-muted-foreground">{hIdx + 1}</td>
                                    <td data-cell="title" className="p-2">
                                      {editingPaymentHistoryIdx === hIdx ? (
                                        <input
                                          type="date"
                                          className="border p-1 max-md:p-2 max-md:w-full rounded text-xs bg-background"
                                          value={editHistDate}
                                          onChange={e => setEditHistDate(e.target.value)}
                                        />
                                      ) : formatDate(h.date)}
                                    </td>
                                    <td data-label="Amount Paid" className="p-2 text-right font-bold text-green-600">
                                      {editingPaymentHistoryIdx === hIdx ? (
                                        <input
                                          type="number"
                                          min="0.01"
                                          step="0.01"
                                          className="border p-1 max-md:p-2 max-md:w-full max-md:text-left rounded text-xs text-right w-24 bg-background"
                                          value={editHistAmount || ''}
                                          onChange={e => setEditHistAmount(Number(e.target.value))}
                                        />
                                      ) : `₹${formatInr(h.amount)}`}
                                    </td>
                                    <td data-label="Running Balance" className="p-2 text-right font-medium text-slate-700">₹{formatInr(h.remainingBalance || 0)}</td>
                                    <td data-cell="actions" className="p-2 text-right">
                                      {editingPaymentHistoryIdx === hIdx ? (
                                        <div className="flex items-center justify-end gap-1">
                                          <button
                                            type="button"
                                            onClick={() => handleSaveEditedPaymentHistory(hIdx)}
                                            className="px-2 py-0.5 max-md:flex-1 max-md:text-sm bg-green-600 text-white rounded text-[11px] font-semibold hover:bg-green-700"
                                          >
                                            {t("save", lang)}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setEditingPaymentHistoryIdx(null)}
                                            className="px-2 py-0.5 max-md:flex-1 max-md:text-sm border rounded text-[11px] hover:bg-muted"
                                          >
                                            {t("cancel", lang)}
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex items-center justify-end gap-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingPaymentHistoryIdx(hIdx)
                                              setEditHistDate(h.date)
                                              setEditHistAmount(Number(h.amount || 0))
                                            }}
                                            className="max-md:px-3 max-md:text-sm max-md:rounded-lg max-md:border text-blue-600 hover:underline font-semibold"
                                          >
                                            {t("edit", lang)}
                                          </button>
                                          {isOwner && (
                                            <button
                                              type="button"
                                              onClick={() => handleDeletePaymentHistory(hIdx)}
                                              className="max-md:px-3 max-md:text-sm max-md:rounded-lg max-md:border text-red-600 hover:underline font-semibold"
                                            >
                                              {t("delete", lang)}
                                            </button>
                                          )}
                                        </div>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>
            </div>

            <div className="p-4 border-t bg-background flex items-center justify-end gap-3 sticky bottom-0 z-10 flex-wrap">
              <button
                onClick={() => {
                  initBillFormatForSession(detailsModal.session)
                  setShareBillContext({ session: detailsModal.session, bills: detailsModal.bills })
                }}
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-sm flex items-center transition-colors shadow-sm"
              >
                <Share2 className="w-4 h-4 mr-1.5" /> {t("shareBill", lang)}
              </button>

              <button 
                onClick={() => setDetailsModal(null)} 
                className="px-6 py-2 border rounded-lg font-medium hover:bg-muted"
              >
                {t("close", lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Payment Completion / Record Partial Payment Modal */}
      {paymentModal && (() => {
        const existingAdv = Number(paymentModal.advance || 0)
        const hasExistingAdv = existingAdv > 0
        const effectiveAdv = hasExistingAdv ? existingAdv : Number(advanceInputAmount || 0)
        const rawBuyerKey = paymentModal.raw_buyer_name || paymentModal.buyer_name
        const buyerAvailAdv = computeAvailableAdvance(advanceTransactions.filter(tx => tx.buyer_name === rawBuyerKey))
        const appliedAdvInput = Math.min(Number(applyAdvanceInPayment || 0), buyerAvailAdv, Math.max(0, Number(paymentModal.overallTotal || 0) - effectiveAdv))
        const additionalInput = Number(paymentInputAmount || 0)
        const grandTotal = Number(paymentModal.overallTotal || 0)
        const recordedOldBalance = oldBalanceByBuyer.get(rawBuyerKey) || 0
        const totalDueWithPrev = Number((grandTotal + Number(previousBalanceInput || 0)).toFixed(2))
        const split = splitBuyerPayment({
          billsDue: Math.max(0, Number((grandTotal - existingAdv).toFixed(2))),
          oldBalance: Number(previousBalanceInput || 0),
          advanceTyped: hasExistingAdv ? 0 : effectiveAdv,
          advanceApplied: appliedAdvInput,
          payment: additionalInput,
        })
        const remainingBalance = Number((split.billsDue + Number(previousBalanceInput || 0) - split.oldBalancePaid).toFixed(2))
        const totalPaid = Number((totalDueWithPrev - remainingBalance).toFixed(2))

        let statusText = 'Pending'
        if (remainingBalance === 0) statusText = 'Completed'
        else if (totalPaid > 0) statusText = 'Partial Payment'

        return (
          <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
            <div className="bg-background w-full max-w-lg rounded-2xl shadow-xl overflow-hidden modal-height flex flex-col">
              <div className="p-5 border-b bg-slate-50 flex justify-between items-center sticky top-0 bg-background z-10">
                <div>
                  <h2 className="text-xl font-bold">{t("paymentSummary", lang)}</h2>
                  <p className="text-xs text-muted-foreground">
                    {paymentModal.buyer_name}
                    {buyerMobileMap.get(paymentModal.buyer_name) ? ` • Phone: ${buyerMobileMap.get(paymentModal.buyer_name)}` : ''} 
                    • {paymentModal.date}
                  </p>
                </div>
                <button onClick={() => setPaymentModal(null)} className="text-slate-400 hover:text-slate-600 text-lg font-medium">✕</button>
              </div>
              
              <div className="p-4 md:p-6 space-y-5 overflow-y-auto flex-1">
                {/* Real-time breakdown metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border text-center">
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{t("overallTotal", lang)}</p>
                    <p className="text-base font-bold text-slate-800">₹{formatInr(grandTotal)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{t("advance", lang)}</p>
                    <p className="text-base font-bold text-purple-600">₹{formatInr(effectiveAdv)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">Additional Paid</p>
                    <p className="text-base font-bold text-blue-600">₹{formatInr(additionalInput)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{t("amountPaid", lang)}</p>
                    <p className="text-base font-bold text-green-600">₹{formatInr(totalPaid)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">{t("balanceAmount", lang)}</p>
                    <p className="text-base font-bold text-red-600">₹{formatInr(remainingBalance)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium">Status</p>
                    <span className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded mt-1 ${
                      statusText === 'Completed' ? 'bg-green-100 text-green-700' :
                      statusText === 'Partial Payment' ? 'bg-orange-100 text-orange-700' :
                      'bg-amber-100 text-amber-700'
                    }`}>
                      {statusText}
                    </span>
                  </div>
                  {(split.oldBalancePaid > 0 || split.newAdvance > 0) && (
                    <div className="col-span-2 sm:col-span-3 bg-purple-50 border border-purple-200 rounded-lg p-2 text-xs font-semibold text-purple-800">
                      {split.oldBalancePaid > 0 && <p>₹{formatInr(split.oldBalancePaid)} {t("toOldBalance", lang)}</p>}
                      {split.newAdvance > 0 && <p>₹{formatInr(split.newAdvance)} {t("toAdvancePayments", lang)}</p>}
                    </div>
                  )}
                </div>
                
                {/* Previous Balance & Advance Amount (2-column layout) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block font-medium text-xs text-slate-700">
                      {t("previousBalance", lang)} (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={recordedOldBalance}
                      step="0.01"
                      disabled={recordedOldBalance === 0}
                      className="w-full border p-2.5 rounded-lg text-base font-semibold bg-background disabled:bg-slate-100"
                      value={previousBalanceInput || ''}
                      onChange={e => setPreviousBalanceInput(Math.min(recordedOldBalance, Math.max(0, Number(e.target.value) || 0)))}
                      placeholder="0.00"
                    />
                    <p className="text-[10px] text-muted-foreground">{t("previousBalanceHint", lang)}</p>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <label className="block font-medium text-xs text-slate-700">{t("advance", lang)} (₹)</label>
                      {hasExistingAdv && (
                        <span className="bg-purple-100 text-purple-700 text-[10px] font-bold px-1.5 py-0.5 rounded">
                          Recorded
                        </span>
                      )}
                    </div>
                    {hasExistingAdv ? (
                      <input 
                        type="number" 
                        className="w-full border p-2.5 rounded-lg text-base font-semibold bg-slate-100 text-purple-800"
                        value={existingAdv}
                        disabled
                        readOnly
                      />
                    ) : (
                      <input 
                        type="number"
                        step="0.01" 
                        className="w-full border p-2.5 rounded-lg text-base font-semibold bg-background"
                        value={advanceInputAmount || ''}
                        onChange={e => setAdvanceInputAmount(Number(e.target.value))}
                        placeholder="0.00"
                      />
                    )}
                  </div>
                </div>

                {/* Remarks */}
                <div className="space-y-1">
                  <label className="block font-medium text-xs text-slate-700">{t("remarks", lang)}</label>
                  <textarea
                    rows={2}
                    className="w-full border p-2.5 rounded-lg text-sm bg-background"
                    value={paymentRemarksInput}
                    onChange={e => setPaymentRemarksInput(e.target.value)}
                    placeholder="Enter remarks..."
                  />
                </div>

                {/* Apply Available Advance (if buyer has advance balance) */}
                {buyerAvailAdv > 0 && (
                  <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 space-y-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-purple-900">{t("availableAdvance", lang)}:</span>
                      <span className="font-bold text-purple-700">₹{formatInr(buyerAvailAdv)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-slate-700">{t("applyAdvance", lang)} (₹)</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="0"
                          max={Math.min(buyerAvailAdv, Math.max(0, grandTotal - effectiveAdv))}
                          step="0.01"
                          className="w-28 border p-1.5 rounded text-xs text-right font-bold bg-background"
                          value={applyAdvanceInPayment || ''}
                          onChange={e => {
                            const maxApp = Math.min(buyerAvailAdv, Math.max(0, grandTotal - effectiveAdv))
                            setApplyAdvanceInPayment(Math.min(Math.max(0, Number(e.target.value) || 0), maxApp))
                          }}
                          placeholder="0.00"
                        />
                        <button
                          type="button"
                          onClick={() => setApplyAdvanceInPayment(Math.min(buyerAvailAdv, Math.max(0, grandTotal - effectiveAdv)))}
                          className="px-2.5 py-1.5 text-[11px] font-semibold bg-purple-600 text-white rounded hover:bg-purple-700"
                        >
                          {t("applyMax", lang)}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Additional Payment Field */}
                <div className="space-y-1">
                  <label className="block font-medium text-xs text-slate-700">
                    Enter Additional Payment Amount Received Today (₹)
                  </label>
                  <input 
                    type="number" 
                    step="0.01"
                    className="w-full border p-2.5 rounded-lg text-lg font-semibold bg-background"
                    value={paymentInputAmount || ''}
                    onChange={e => setPaymentInputAmount(Number(e.target.value))}
                    placeholder={`Max ₹${formatInr(remainingBalance)}`}
                  />
                </div>

                {/* Payment History Preview */}
                {Array.isArray(paymentModal.payment_history) && paymentModal.payment_history.length > 0 && (
                  <div className="space-y-2 border-t pt-3">
                    <h3 className="text-sm font-bold text-slate-800">{t("paymentHistorySection", lang)}</h3>
                    <div className="border rounded-lg overflow-hidden text-xs">
                      <table className="w-full text-left">
                        <thead className="bg-slate-100 font-semibold text-slate-600">
                          <tr>
                            <th className="max-sm:hidden p-2">#</th>
                            <th className="p-2">Date</th>
                            <th className="p-2 text-right font-semibold">Amount Paid</th>
                            <th className="p-2 text-right font-semibold">Running Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {paymentModal.payment_history.map((h, i) => (
                            <tr key={i} className="border-t">
                              <td className="max-sm:hidden p-2 text-muted-foreground">{i + 1}</td>
                              <td className="p-2">
                                {formatDate(h.date)}
                                {h.remarks === "Advance Payment" && (
                                  <span className="ml-1.5 bg-purple-100 text-purple-700 text-[10px] font-bold px-1.5 py-0.5 rounded">Advance</span>
                                )}
                              </td>
                              <td className="p-2 text-right font-bold text-green-600">₹{formatInr(h.amount)}</td>
                              <td className="p-2 text-right font-medium text-slate-700">₹{formatInr(h.remainingBalance || 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 border-t flex flex-col gap-2 bg-slate-50">
                <button 
                  onClick={() => handleSavePaymentWithHistory(false)} 
                  disabled={savingPayment}
                  className="w-full bg-orange-100 text-orange-700 py-3 rounded-xl font-semibold hover:bg-orange-200 transition-colors disabled:opacity-50"
                >
                  Save Payment
                </button>
                <button 
                  onClick={() => handleSavePaymentWithHistory(true)} 
                  disabled={savingPayment}
                  className="w-full bg-primary text-primary-foreground py-3 rounded-xl font-semibold hover:bg-primary/90 transition-colors shadow-sm flex justify-center items-center"
                >
                  <CheckCircle2 className="w-5 h-5 mr-2" /> Complete Payment
                </button>
                <button 
                  onClick={() => setPaymentModal(null)} 
                  className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 font-medium mt-1"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Post-Completion Export Prompt */}
      {exportPromptSession && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-md rounded-2xl shadow-xl overflow-hidden flex flex-col items-center p-4 md:p-6 text-center modal-height overflow-y-auto">
            <div className="w-14 h-14 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-3">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-bold mb-1">Payment Completed!</h2>
            <p className="text-muted-foreground text-sm mb-5">The payment has been marked as completed successfully.</p>

            <div className="w-full mb-5">
              <BillFormatSelector
                lang={lang}
                value={selectedBillFormat}
                onChange={setSelectedBillFormat}
                rememberPreference={rememberFormatPreference}
                onRememberChange={setRememberFormatPreference}
                hasSavedPreference={hasSavedBuyerPref}
              />
            </div>
            
            <div className="w-full flex flex-col gap-2.5">
              <button onClick={() => executeBillExportAction(exportPromptSession, 'download')} className="w-full flex items-center justify-center py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors">
                <Download className="w-5 h-5 mr-2" /> {t("downloadPdf", lang)}
              </button>
              <button onClick={() => executeBillExportAction(exportPromptSession, 'print')} className="w-full flex items-center justify-center py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors">
                <Printer className="w-5 h-5 mr-2" /> {t("printBill", lang)}
              </button>
              <button onClick={() => executeBillExportAction(exportPromptSession, 'whatsapp')} className="w-full flex items-center justify-center py-3 bg-green-50 text-green-700 hover:bg-green-100 rounded-xl font-medium transition-colors">
                <Share2 className="w-5 h-5 mr-2" /> {t("whatsAppShare", lang)}
              </button>
              <button onClick={() => setExportPromptSession(null)} className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 font-medium mt-1">
                {t("close", lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Invoice Modal */}
      {editingInvoice && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-lg rounded-2xl shadow-xl overflow-hidden flex flex-col modal-height">
            <div className="p-5 border-b bg-slate-50 flex justify-between items-center sticky top-0 bg-background z-10">
              <div>
                <h2 className="text-xl font-bold">Edit Invoice</h2>
                <p className="text-xs text-muted-foreground">{editingInvoice.invoiceNumber ? `Invoice #${editingInvoice.invoiceNumber}` : 'Edit Invoice'}</p>
              </div>
              <button onClick={() => setEditingInvoice(null)} className="text-slate-400 hover:text-slate-600 text-lg font-medium">✕</button>
            </div>

            <div className="p-4 md:p-6 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Date</label>
                  <input 
                    type="date"
                    className="w-full border p-2 rounded text-sm"
                    value={editInvoiceDate}
                    onChange={e => setEditInvoiceDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Vehicle Number</label>
                  <input 
                    type="text"
                    placeholder="AP 37 TD 5799"
                    className="w-full border p-2 rounded text-sm uppercase font-semibold tracking-wide bg-background"
                    value={editInvoiceVehicleNumber}
                    onChange={e => setEditInvoiceVehicleNumber(formatVehicleNumber(e.target.value))}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">{t("driverName", lang)}</label>
                  <input 
                    type="text"
                    placeholder="Enter driver name"
                    className="w-full border p-2 rounded text-sm bg-background"
                    value={editInvoiceDriverName}
                    onChange={e => setEditInvoiceDriverName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">{t("driverPhone", lang)}</label>
                  <input 
                    type="tel" 
                    maxLength={10}
                    placeholder="10 digit phone number" 
                    className="w-full border p-2 rounded text-sm bg-background font-mono" 
                    value={editInvoiceDriverPhone} 
                    onChange={e => setEditInvoiceDriverPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} 
                  />
                </div>
              </div>

              {/* Items Section */}
              <div className="space-y-2 border-t pt-3">
                <h3 className="text-sm font-bold text-slate-800 mb-1">Items Breakdown</h3>
                <div className="bg-slate-50 p-3 rounded-lg border space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-xs font-bold text-slate-500 border-b pb-1">
                    <div>Item</div>
                    <div className="text-center">Qty</div>
                    <div className="text-center">Rate (₹)</div>
                  </div>
                  {editInvoiceItems.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                      <div className="text-xs font-medium text-slate-800 sm:truncate">{item.name}</div>
                      <input 
                        type="number" 
                        className="border p-1 rounded text-xs text-center font-medium bg-background" 
                        value={item.quantity || ''} 
                        onChange={e => handleEditInvoiceItemChange(idx, 'quantity', Number(e.target.value))} 
                        placeholder="0" 
                      />
                      <input 
                        type="number" 
                        step="0.01" 
                        className="border p-1 rounded text-xs text-center font-medium bg-background" 
                        value={item.rate || ''} 
                        onChange={e => handleEditInvoiceItemChange(idx, 'rate', Number(e.target.value))} 
                        placeholder="0.00" 
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Additional Expenses Section in Edit Invoice Modal */}
              <div className="space-y-2 border-t pt-3">
                <div className="flex justify-between items-center">
                  <h3 className="text-sm font-bold text-slate-800">{t("additionalExpenses", lang)}</h3>
                  <button 
                    type="button"
                    onClick={handleAddEditInvoiceExpense}
                    className="text-xs bg-primary text-primary-foreground px-2.5 py-1 rounded font-medium hover:bg-primary/90 transition-colors shadow-sm flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> {t("addExpense", lang)}
                  </button>
                </div>

                <datalist id="edit-expense-suggestions">
                  <option value="Van Charges" />
                  <option value="Loading Charges" />
                  <option value="Loading Workers Wages" />
                  <option value="Transport Charges" />
                  <option value="Driver Charges" />
                  <option value="Other Expenses" />
                </datalist>

                <div className="bg-slate-50 p-3 rounded-lg border space-y-2">
                  {editInvoiceAdditionalExpenses.map((exp, expIdx) => (
                    <div key={expIdx} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                      <input 
                        type="text" 
                        list="edit-expense-suggestions"
                        placeholder="Expense Name (e.g. Van Charges)"
                        className="basis-full sm:basis-0 sm:flex-1 min-w-0 border p-1.5 rounded text-xs bg-background"
                        value={exp.name}
                        onChange={e => handleEditInvoiceExpenseChange(expIdx, 'name', e.target.value)}
                      />
                      <div className="flex-1 sm:flex-none sm:w-28 flex items-center gap-1">
                        <span className="text-xs font-bold text-muted-foreground">₹</span>
                        <input 
                          type="number" 
                          min="0" 
                          step="0.01" 
                          placeholder="0.00" 
                          className="w-full border p-1.5 rounded text-xs text-right font-semibold bg-background" 
                          value={exp.amount || ''} 
                          onChange={e => handleEditInvoiceExpenseChange(expIdx, 'amount', e.target.value)} 
                        />
                      </div>
                      <button 
                        type="button"
                        onClick={() => handleRemoveEditInvoiceExpense(expIdx)}
                        className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded transition-colors"
                        title={t("delete", lang)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  {editInvoiceAdditionalExpenses.length === 0 && (
                    <div className="text-center py-2 text-xs text-muted-foreground">
                      No additional expenses added. Click "+ Add Expense" to add.
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t pt-3 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Advance Amount (₹)</label>
                  <input 
                    type="number" 
                    step="0.01" 
                    className="w-full border p-2 rounded text-sm font-semibold bg-background" 
                    value={editInvoiceAdvance || ''} 
                    onChange={e => setEditInvoiceAdvance(Number(e.target.value))} 
                    placeholder="0.00" 
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground mb-1">Additional Paid (₹)</label>
                  <input 
                    type="number" 
                    step="0.01" 
                    className="w-full border p-2 rounded text-sm font-semibold bg-background" 
                    value={editInvoicePartialPayment || ''} 
                    onChange={e => setEditInvoicePartialPayment(Number(e.target.value))} 
                    placeholder="0.00" 
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">{t("additionalPaidHint", lang)}</p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted-foreground mb-1">Remarks</label>
                <textarea 
                  className="w-full border p-2 rounded text-xs" 
                  rows={2} 
                  value={editInvoiceRemarks} 
                  onChange={e => setEditInvoiceRemarks(e.target.value)} 
                  placeholder="Enter remarks..." 
                />
              </div>

              {(() => {
                const editItemsTotal = editInvoiceItems.reduce((sum, item) => sum + item.total, 0)
                const editExpensesTotal = editInvoiceAdditionalExpenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0)
                const editGrandTotal = Number((editItemsTotal + editExpensesTotal).toFixed(2))

                return (
                  <div className="bg-slate-100 p-3 rounded-lg border space-y-1.5 text-sm font-semibold">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{t("itemsTotal", lang)}:</span>
                      <span>₹{formatInr(editItemsTotal)}</span>
                    </div>
                    {editExpensesTotal > 0 && (
                      <div className="flex justify-between text-xs text-purple-700">
                        <span>{t("additionalExpensesTotal", lang)}:</span>
                        <span>+ ₹{formatInr(editExpensesTotal)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-primary text-base font-bold border-t pt-1">
                      <span>{t("grandTotal", lang)}:</span>
                      <span>₹{formatInr(editGrandTotal)}</span>
                    </div>
                  </div>
                )
              })()}
            </div>

            <div className="p-4 border-t bg-slate-50 flex gap-3">
              <button 
                onClick={() => setEditingInvoice(null)} 
                className="flex-1 py-2.5 border rounded-xl font-semibold hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={handleSaveEditedInvoice} 
                className="flex-1 py-2.5 bg-primary text-primary-foreground rounded-xl font-semibold hover:bg-primary/90 transition-colors shadow-sm"
              >
                Save Updates
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sales Combined Export Prompt Modal */}
      {salesGroupExportPrompt && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-md rounded-2xl shadow-xl overflow-hidden flex flex-col items-center p-4 md:p-6 text-center modal-height overflow-y-auto">
            <div className="w-14 h-14 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center mb-3">
              <Printer className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-bold mb-1">{salesGroupExportPrompt.label}</h2>
            <p className="text-muted-foreground text-sm mb-5">
              {salesGroupExportPrompt.session.buyer_name} • {formatDate(salesGroupExportPrompt.session.date)}
            </p>

            <div className="w-full mb-5">
              <BillFormatSelector
                lang={lang}
                value={selectedBillFormat}
                onChange={setSelectedBillFormat}
                rememberPreference={rememberFormatPreference}
                onRememberChange={setRememberFormatPreference}
                hasSavedPreference={hasSavedBuyerPref}
              />
            </div>
            
            <div className="w-full flex flex-col gap-2.5">
              <button 
                onClick={() => executeBillExportAction(salesGroupExportPrompt.session, 'download')} 
                className="w-full flex items-center justify-center py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors"
              >
                <Download className="w-5 h-5 mr-2" /> {t("downloadPdf", lang)}
              </button>
              <button 
                onClick={() => executeBillExportAction(salesGroupExportPrompt.session, 'print')} 
                className="w-full flex items-center justify-center py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors"
              >
                <Printer className="w-5 h-5 mr-2" /> {t("printBill", lang)}
              </button>
              <button 
                onClick={() => executeBillExportAction(salesGroupExportPrompt.session, 'whatsapp')} 
                className="w-full flex items-center justify-center py-3 bg-green-50 text-green-700 hover:bg-green-100 rounded-xl font-medium transition-colors"
              >
                <Share2 className="w-5 h-5 mr-2" /> {t("whatsAppShare", lang)}
              </button>
              <button 
                onClick={() => setSalesGroupExportPrompt(null)} 
                className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 font-medium mt-1"
              >
                {t("close", lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Bill Modal (opened from View Details) */}
      {shareBillContext && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-md rounded-2xl shadow-xl overflow-hidden flex flex-col items-center p-4 md:p-6 text-center modal-height overflow-y-auto">
            <div className="w-14 h-14 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-3">
              <Share2 className="w-7 h-7" />
            </div>
            <h2 className="text-2xl font-bold mb-1">{t("shareBill", lang)}</h2>
            <p className="text-muted-foreground text-sm mb-1">
              {shareBillContext.session.buyer_name} • {formatDate(shareBillContext.session.date)}
            </p>
            <p className="text-muted-foreground text-xs mb-5">
              {t("shareBillSubtitle", lang)}
            </p>

            <div className="w-full mb-5">
              <BillFormatSelector
                lang={lang}
                value={selectedBillFormat}
                onChange={setSelectedBillFormat}
                rememberPreference={rememberFormatPreference}
                onRememberChange={setRememberFormatPreference}
                hasSavedPreference={hasSavedBuyerPref}
              />
            </div>

            <div className="w-full flex flex-col gap-2.5">
              <button
                onClick={() => executeBillExportAction(shareBillContext.session, 'download', shareBillContext.bills)}
                className="w-full flex items-center justify-center py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors"
              >
                <Download className="w-5 h-5 mr-2" /> {t("downloadPdf", lang)}
              </button>
              <button
                onClick={() => executeBillExportAction(shareBillContext.session, 'print', shareBillContext.bills)}
                className="w-full flex items-center justify-center py-3 bg-slate-100 hover:bg-slate-200 rounded-xl font-medium transition-colors"
              >
                <Printer className="w-5 h-5 mr-2" /> {t("printBill", lang)}
              </button>
              <button
                onClick={() => executeBillExportAction(shareBillContext.session, 'whatsapp', shareBillContext.bills)}
                className="w-full flex items-center justify-center py-3 bg-green-50 text-green-700 hover:bg-green-100 rounded-xl font-medium transition-colors"
              >
                <Share2 className="w-5 h-5 mr-2" /> {t("whatsAppShare", lang)}
              </button>
              <button
                onClick={() => setShareBillContext(null)}
                className="w-full py-2 text-sm text-slate-500 hover:text-slate-700 font-medium mt-1"
              >
                {t("close", lang)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Sales Bill Confirmation Modal */}
      {deletingSalesBill && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-md rounded-2xl shadow-xl overflow-hidden p-4 md:p-6 space-y-4">
            <div className="flex items-center gap-3 text-red-600">
              <div className="p-3 bg-red-100 rounded-full">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Delete Sales Invoice</h3>
                <p className="text-xs text-muted-foreground">Move this invoice to the Recycle Bin?</p>
              </div>
            </div>

            <div className="bg-slate-50 border rounded-xl p-4 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Invoice #:</span>
                <span className="font-semibold">{deletingSalesBill.invoiceNumber || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Buyer:</span>
                <span className="font-semibold">{detailsModal?.session.buyer_name || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Amount:</span>
                <span className="font-bold text-red-600">₹{formatInr(deletingSalesBill.grandTotal)}</span>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              This invoice will be moved to the Recycle Bin. You can restore it anytime from Settings → Recycle Bin.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setDeletingSalesBill(null)}
                className="px-4 py-2 border rounded-lg hover:bg-muted text-sm font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteSalesBill}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-medium transition-colors shadow-sm"
              >
                Move to Recycle Bin
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Record Standalone Advance Modal */}
      {recordAdvanceModalOpen && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-md rounded-2xl shadow-xl overflow-hidden p-4 md:p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold">{t("recordAdvance", lang)}</h3>
              <button onClick={() => setRecordAdvanceModalOpen(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <form onSubmit={handleSaveStandaloneAdvance} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{t("addBuyer", lang).replace("New ", "")} *</label>
                <select
                  className="w-full border p-2 rounded-lg text-sm bg-background"
                  value={advBuyerName}
                  onChange={e => setAdvBuyerName(e.target.value)}
                  required
                >
                  <option value="">Select Buyer</option>
                  {allBuyersList.map(b => (
                    <option key={b.name} value={b.name}>{lang === 'te' && b.name_te ? b.name_te : b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t("advanceAmount", lang)} (₹) *</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="w-full border p-2 rounded-lg text-sm bg-background font-semibold"
                  value={advAmountInput || ''}
                  onChange={e => setAdvAmountInput(Number(e.target.value))}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t("advanceReceivedDate", lang)} *</label>
                <input
                  type="date"
                  className="w-full border p-2 rounded-lg text-sm bg-background"
                  value={advDateInput}
                  onChange={e => setAdvDateInput(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">{t("remarks", lang)}</label>
                <input
                  type="text"
                  className="w-full border p-2 rounded-lg text-sm bg-background"
                  value={advRemarksInput}
                  onChange={e => setAdvRemarksInput(e.target.value)}
                  placeholder="Optional remarks"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setRecordAdvanceModalOpen(false)} className="px-4 py-2 border rounded-lg text-sm">{t("cancel", lang)}</button>
                <button type="submit" className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-semibold hover:bg-purple-700">{t("save", lang)}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Old Balance Modal */}
      {oldBalanceModalOpen && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-lg rounded-2xl shadow-xl overflow-hidden p-4 md:p-6 space-y-4 modal-height overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-bold">{editingOldBalance ? t("editOldBalance", lang) : t("addOldBalance", lang)}</h3>
              <button onClick={() => setOldBalanceModalOpen(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <form onSubmit={handleSaveOldBalance} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">{t("addBuyer", lang).replace("New ", "")} *</label>
                <select
                  className="w-full border p-2 rounded-lg text-sm bg-background"
                  value={obBuyerName}
                  onChange={e => setObBuyerName(e.target.value)}
                  disabled={!!editingOldBalance}
                  required
                >
                  <option value="">Select Buyer</option>
                  {allBuyersList.map(b => (
                    <option key={b.name} value={b.name}>{lang === 'te' && b.name_te ? b.name_te : b.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">{t("oldBalance", lang)} (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-full border p-2 rounded-lg text-sm bg-background font-semibold"
                    value={obAmountInput || ''}
                    onChange={e => setObAmountInput(Number(e.target.value))}
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">{t("date", lang)} *</label>
                  <input
                    type="date"
                    className="w-full border p-2 rounded-lg text-sm bg-background"
                    value={obDateInput}
                    onChange={e => setObDateInput(e.target.value)}
                    required
                  />
                </div>
              </div>
              {editingOldBalance && (
                <div>
                  <label className="block text-xs font-semibold mb-1">{t("settleOldBalance", lang)} (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-full border p-2 rounded-lg text-sm bg-background font-semibold"
                    value={obPayInput || ''}
                    onChange={e => setObPayInput(Number(e.target.value))}
                    placeholder="Payment received towards old balance"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1">{t("remarks", lang)}</label>
                <input
                  type="text"
                  className="w-full border p-2 rounded-lg text-sm bg-background"
                  value={obRemarksInput}
                  onChange={e => setObRemarksInput(e.target.value)}
                  placeholder="Optional remarks"
                />
              </div>
              <div className="flex justify-between items-center gap-2 pt-2">
                {editingOldBalance && isOwner ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteOldBalance(editingOldBalance)}
                    className="px-4 py-2 bg-red-50 text-red-600 border border-red-200 rounded-lg text-sm font-semibold hover:bg-red-100"
                  >
                    {t("delete", lang)}
                  </button>
                ) : <div />}
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setOldBalanceModalOpen(false)} className="px-4 py-2 border rounded-lg text-sm">{t("cancel", lang)}</button>
                  <button type="submit" className="px-4 py-2 bg-amber-600 text-white rounded-lg text-sm font-semibold hover:bg-amber-700">{t("save", lang)}</button>
                </div>
              </div>
            </form>

            {oldBalancesList.length > 0 && (
              <div className="border-t pt-3 space-y-2">
                <h4 className="text-xs font-bold uppercase text-muted-foreground">{t("oldBalanceHistory", lang)}</h4>
                <div className="max-h-44 overflow-y-auto space-y-2">
                  {oldBalancesList.map(ob => (
                    <div key={ob.id} className="border rounded-lg p-2.5 text-xs flex justify-between items-center bg-muted/20">
                      <div>
                        <div className="font-semibold">{ob.buyer_name}</div>
                        <div className="text-muted-foreground">{formatDate(ob.entry_date)} • {ob.status}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-amber-700">₹{formatInr(ob.remaining_amount)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOldBalance(ob)
                            setObBuyerName(ob.buyer_name)
                            setObAmountInput(ob.original_amount)
                            setObPayInput(0)
                            setObRemarksInput(ob.remarks || "")
                          }}
                          className="text-blue-600 hover:underline font-semibold"
                        >
                          {t("edit", lang)}
                        </button>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => handleDeleteOldBalance(ob)}
                            className="text-red-600 hover:underline font-semibold"
                          >
                            {t("delete", lang)}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Buyer-Wise Payment Summary Modal */}
      {buyerSummaryOpen && (
        <div className="!mt-0 fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-background w-full max-w-4xl rounded-2xl shadow-xl overflow-hidden flex flex-col modal-height">
            <div className="p-5 border-b flex justify-between items-center">
              <h3 className="text-lg font-bold">{t("buyerSummary", lang)}</h3>
              <button onClick={() => setBuyerSummaryOpen(false)} className="text-muted-foreground hover:text-foreground">✕</button>
            </div>
            <div className="p-4 overflow-auto flex-1">
              <table className="phone-cards w-full text-xs text-left">
                <thead className="bg-muted">
                  <tr>
                    <th className="px-3 py-2">{t("addBuyer", lang).replace("New ", "")}</th>
                    <th className="px-3 py-2 text-right">{t("oldBalance", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("currentBills", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("outstandingAmount", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("advanceReceived", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("advanceApplied", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("availableAdvance", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("amountReceived", lang)}</th>
                    <th className="px-3 py-2 text-right">{t("totalDue", lang)}</th>
                  </tr>
                </thead>
                <tbody>
                  {allBuyersList.map(b => {
                    const ob = oldBalanceByBuyer.get(b.name) || 0
                    const pendingSess = pendingSessions.find(s => (s.raw_buyer_name || s.buyer_name) === b.name)
                    const currentRem = pendingSess ? Math.max(0, Number((pendingSess.overallTotal - (pendingSess.advance || 0)).toFixed(2))) : 0
                    const totalOut = Number((ob + currentRem).toFixed(2))
                    const buyerTxs = advanceTransactions.filter(tx => tx.buyer_name === b.name)
                    const advReceived = buyerTxs.filter(tx => tx.transaction_type === "received").reduce((s, tx) => s + Number(tx.amount || 0), 0)
                    const advApplied = buyerTxs.reduce((s, tx) => s + (tx.transaction_type === "applied" ? Number(tx.amount || 0) : tx.transaction_type === "reversal" ? -Number(tx.amount || 0) : 0), 0)
                    const availAdv = computeAvailableAdvance(buyerTxs)
                    const paymentsRec = pendingSess ? Number(pendingSess.advance || 0) : 0
                    if (ob === 0 && currentRem === 0 && availAdv === 0 && advReceived === 0) return null
                    return (
                      <tr key={b.name} className="border-b">
                        <td data-cell="title" className="px-3 py-2 font-semibold">{lang === 'te' && b.name_te ? b.name_te : b.name}</td>
                        <td data-label={t("oldBalance", lang)} className="px-3 py-2 text-right text-amber-700 font-semibold">₹{formatInr(ob)}</td>
                        <td data-label={t("currentBills", lang)} className="px-3 py-2 text-right">₹{formatInr(currentRem)}</td>
                        <td data-label={t("outstandingAmount", lang)} className="px-3 py-2 text-right font-bold">₹{formatInr(totalOut)}</td>
                        <td data-label={t("advanceReceived", lang)} className="px-3 py-2 text-right text-purple-600">₹{formatInr(advReceived)}</td>
                        <td data-label={t("advanceApplied", lang)} className="px-3 py-2 text-right text-blue-600">₹{formatInr(advApplied)}</td>
                        <td data-label={t("availableAdvance", lang)} className="px-3 py-2 text-right text-purple-700 font-semibold">₹{formatInr(availAdv)}</td>
                        <td data-label={t("amountReceived", lang)} className="px-3 py-2 text-right text-green-600">₹{formatInr(paymentsRec)}</td>
                        <td data-label={t("totalDue", lang)} className="px-3 py-2 text-right text-red-600 font-bold">₹{formatInr(totalOut)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="p-4 border-t flex justify-end">
              <button onClick={() => setBuyerSummaryOpen(false)} className="px-4 py-2 border rounded-lg text-sm">{t("close", lang)}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
