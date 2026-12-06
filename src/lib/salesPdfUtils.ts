import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { formatDate, formatFilenameDate, getItemUnit } from "./utils"

import {
  formatQuantity,
  generateProfessionalPDF,
  generateQuantityOnlyPDF,
  type PDFDocumentData,
  type QuantityOnlyPDFDocumentData,
} from "./pdfTemplate"
export { formatQuantity }

export type SalesBillFormat = 'detailed' | 'quantity_only'

const BUYER_BILL_FORMAT_STORAGE_KEY = 'sdt_buyer_bill_format_prefs'

const normalizeBuyerPrefKey = (buyerName?: string | null): string => {
  return (buyerName || '').trim().toLowerCase()
}

export const getBuyerBillFormatPreference = (buyerName?: string | null): SalesBillFormat => {
  const key = normalizeBuyerPrefKey(buyerName)
  if (!key) return 'detailed'
  try {
    const raw = localStorage.getItem(BUYER_BILL_FORMAT_STORAGE_KEY)
    if (!raw) return 'detailed'
    const parsed = JSON.parse(raw)
    return parsed?.[key] === 'quantity_only' ? 'quantity_only' : 'detailed'
  } catch {
    return 'detailed'
  }
}

export const setBuyerBillFormatPreference = (buyerName: string | null | undefined, format: SalesBillFormat): void => {
  const key = normalizeBuyerPrefKey(buyerName)
  if (!key) return
  try {
    const raw = localStorage.getItem(BUYER_BILL_FORMAT_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    parsed[key] = format
    localStorage.setItem(BUYER_BILL_FORMAT_STORAGE_KEY, JSON.stringify(parsed))
  } catch (err) {
    console.warn("Failed to save buyer bill format preference:", err)
  }
}

export const hasBuyerBillFormatPreference = (buyerName?: string | null): boolean => {
  const key = normalizeBuyerPrefKey(buyerName)
  if (!key) return false
  try {
    const raw = localStorage.getItem(BUYER_BILL_FORMAT_STORAGE_KEY)
    if (!raw) return false
    const parsed = JSON.parse(raw)
    return parsed?.[key] === 'detailed' || parsed?.[key] === 'quantity_only'
  } catch {
    return false
  }
}

export type GroupedSaleSession = {
  id: string
  buyer_name: string
  raw_buyer_name?: string
  date: string
  billsCount: number
  overallTotal: number
  advance?: number
  status: 'Pending' | 'Partial Payment' | 'Completed'
  bill_ids: string[]
  partial_payment: number
  payment_date?: string | null
  payment_history?: { date: string, amount: number, remainingBalance?: number, remarks?: string }[]
}

export type SalesBillBreakdown = {
  id?: string
  invoiceNumber: string | null
  vehicleNumber?: string | null
  driverName?: string | null
  driverPhone?: string | null
  date: string
  items: { name: string, quantity: number, rate: number, total: number, unit?: string }[]
  itemsTotal?: number
  additionalExpenses?: { name: string, amount: number }[]
  additionalExpensesTotal?: number
  grandTotal: number
  advance?: number
  remarks?: string | null
  partial_payment?: number
  payment_date?: string | null
  payment_status?: 'Pending' | 'Partial Payment' | 'Completed'
  payment_history?: { date: string, amount: number, remainingBalance?: number, remarks?: string }[]
}

export const fetchSalesBillBreakdowns = async (session: GroupedSaleSession, lang?: 'en' | 'te'): Promise<SalesBillBreakdown[]> => {
  const { data: fullBills } = await supabase
    .from('sales')
    .select('*')
    .in('id', session.bill_ids)
    .order('created_at', { ascending: true })

  const reconstructedBills = fullBills?.map(fb => {
    const itemsJson = fb.items || {}
    const formattedItems = Object.entries(itemsJson)
      .filter(([k]) => k !== '_additional_expenses')
      .map(([_, i]: [string, any]) => ({
        name: lang === 'te' && i.name_te ? i.name_te : i.name,
        quantity: i.quantity,
        unit: i.unit,
        rate: i.rate,
        total: i.total
      }))

    const itemsTotal = formattedItems.reduce((sum: number, item: any) => sum + (Number(item.total) || 0), 0)
    const rawExpenses = Array.isArray(fb.additional_expenses) && fb.additional_expenses.length > 0
      ? fb.additional_expenses
      : (Array.isArray(fb.items?._additional_expenses) ? fb.items._additional_expenses : [])

    const expensesArray: { name: string, amount: number }[] = rawExpenses.map((e: any) => ({
      name: String(e.name || ''),
      amount: Number(e.amount || 0)
    }))
    const expensesTotal = expensesArray.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0)
    const grandTotal = Number(fb.total_amount ?? (itemsTotal + expensesTotal))
    
    return {
      id: fb.id,
      invoiceNumber: fb.invoice_number,
      vehicleNumber: fb.vehicle_number,
      driverName: fb.driver_name,
      driverPhone: fb.driver_phone,
      date: fb.date,
      items: formattedItems,
      itemsTotal,
      additionalExpenses: expensesArray,
      additionalExpensesTotal: expensesTotal,
      grandTotal,
      advance: fb.advance || 0,
      remarks: fb.remarks,
      partial_payment: fb.partial_payment,
      payment_date: fb.payment_date,
      payment_status: fb.payment_status,
      payment_history: fb.payment_history || []
    }
  }) || []

  return reconstructedBills
}

const isValidFieldValue = (val: unknown): val is string => {
  if (val === null || val === undefined) return false
  const str = String(val).trim()
  if (!str) return false
  if (str === '-' || str === '--' || str === '---' || str === 'N/A' || str === 'n/a') return false
  if (str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined' || str.toLowerCase() === 'unknown') return false
  return true
}

// Header is imported from pdfTemplate

export const generateSalesCombinedPDF = async (
  session: GroupedSaleSession, 
  action: 'download' | 'print' | 'blob', 
  lang: 'en' | 'te' = 'en',
  preloadedBills?: SalesBillBreakdown[]
): Promise<Blob | undefined> => {
  const toastId = toast.loading("Generating PDF...")
  try {
    let bills = preloadedBills
    if (!bills) {
      bills = await fetchSalesBillBreakdowns(session, lang)
    }
    
    // Consolidate payment history from bills and session
    const historyMap = new Map<string, { date: string, amount: number, remarks?: string }>()
    
    // Check session.payment_history first
    if (Array.isArray(session.payment_history) && session.payment_history.length > 0) {
      session.payment_history.forEach(h => {
        if (h && Number(h.amount) > 0 && h.date) {
          if (h.remarks === "Advance Payment") return
          const key = (h as any).id || `${h.date}_${h.amount}`
          if (!historyMap.has(key)) {
            historyMap.set(key, { date: h.date, amount: Number(h.amount), remarks: h.remarks })
          }
        }
      })
    }

    bills.forEach(b => {
      if (Array.isArray(b.payment_history) && b.payment_history.length > 0) {
        b.payment_history.forEach(h => {
          if (h && Number(h.amount) > 0 && h.date) {
            if (h.remarks === "Advance Payment") return
            const key = (h as any).id || `${h.date}_${h.amount}`
            if (!historyMap.has(key)) {
              historyMap.set(key, { date: h.date, amount: Number(h.amount), remarks: h.remarks })
            }
          }
        })
      }
    })

    const historyList = Array.from(historyMap.values()).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    const totalActualPayments = historyList.reduce((sum, h) => sum + Number(h.amount || 0), 0)
    const additionalPayments = totalActualPayments > 0 ? totalActualPayments : (session.partial_payment || 0)
    const sessionAdvance = Number(session.advance || 0)
    const billAdvance = bills.reduce((sum, b) => sum + Number(b.advance || 0), 0)
    const totalPaid = Math.max(sessionAdvance, totalActualPayments > 0 ? (sessionAdvance > totalActualPayments ? sessionAdvance : totalActualPayments) : (billAdvance + additionalPayments))
    const balance = Math.max(0, Number((session.overallTotal - totalPaid).toFixed(2)))

    let paymentStatus = "Pending"
    if (balance === 0) {
      paymentStatus = "Completed"
    } else if (totalPaid > 0) {
      paymentStatus = "Partial Paid"
    } else {
      paymentStatus = "Pending"
    }

    const sortedHistory = historyList

    const latestDateFromBills = bills.map(b => b.payment_date).filter(Boolean).sort((a, b) => new Date(b!).getTime() - new Date(a!).getTime())[0]
    const latestDateFromHistory = sortedHistory.length > 0 ? sortedHistory[sortedHistory.length - 1].date : null
    const effectivePaymentDate = session.payment_date || latestDateFromHistory || latestDateFromBills || session.date

    // Fetch buyer phone number and old/previous balance if available
    let buyerMobile: string | null = null
    let previousBalance = 0
    const rawBuyer = isValidFieldValue(session.raw_buyer_name)
      ? session.raw_buyer_name.trim()
      : (isValidFieldValue(session.buyer_name) ? session.buyer_name.trim() : '')
    if (rawBuyer) {
      const { data: bData } = await supabase.from('buyers').select('mobile').eq('name', rawBuyer).maybeSingle()
      if (bData && isValidFieldValue(bData.mobile)) {
        buyerMobile = bData.mobile.trim()
      }
      if (session.status !== 'Completed') {
        const { data: obRows } = await supabase
          .from('buyer_old_balances')
          .select('remaining_amount')
          .eq('buyer_name', rawBuyer)
        if (obRows) {
          previousBalance = obRows.reduce((s, r: any) => s + Number(r.remaining_amount || 0), 0)
        }
      }
    }

    const safeBuyerName = isValidFieldValue(session.buyer_name) ? session.buyer_name.trim() : 'Buyer'

    const documentData: PDFDocumentData = {
      title: "SALES INVOICE",
      subHeader: lang === 'te' ? "విస్సాకోడేరు బ్రిడ్జ్ దగ్గర, భీమవరం[534201]." : "NEAR VISSAKODERU BRIDGE, BHIMAVARAM[534201].",
      filename: `${safeBuyerName}_${formatFilenameDate(session.date || session.payment_date)}.pdf`,
      bills: bills.map(bill => {
        const metadataLeft: string[] = []

        if (isValidFieldValue(session.buyer_name)) {
          metadataLeft.push(`Buyer Name: ${session.buyer_name.trim()}`)
        }
        if (isValidFieldValue(buyerMobile)) {
          metadataLeft.push(`Phone No: ${buyerMobile.trim()}`)
        }
        if (isValidFieldValue(bill.vehicleNumber)) {
          metadataLeft.push(`Vehicle No: ${bill.vehicleNumber!.trim()}`)
        }
        if (isValidFieldValue(bill.driverName)) {
          metadataLeft.push(`Driver Name: ${bill.driverName!.trim()}`)
        }
        if (isValidFieldValue(bill.driverPhone)) {
          metadataLeft.push(`Driver Phone: ${bill.driverPhone!.trim()}`)
        }
        if (isValidFieldValue(bill.remarks)) {
          metadataLeft.push(`Remarks: ${bill.remarks!.trim()}`)
        }

        const metadataRight: string[] = []
        if (isValidFieldValue(bill.invoiceNumber)) {
          metadataRight.push(`Invoice No: #${bill.invoiceNumber!.trim()}`)
        }
        if (isValidFieldValue(bill.date)) {
          metadataRight.push(`Date: ${formatDate(bill.date)}`)
        }

        const displayItems = (bill.items || []).filter((item: any) => item && item.quantity > 0 && item.total > 0).map((i: any) => ({
          name: i.name,
          quantity: i.quantity,
          unit: i.unit,
          rate: i.rate,
          total: i.total
        }))

        return {
          metadataLeft,
          metadataRight,
          items: displayItems,
          itemsTotal: bill.itemsTotal,
          additionalExpenses: bill.additionalExpenses,
          additionalExpensesTotal: bill.additionalExpensesTotal,
          grandTotal: bill.grandTotal || 0
        }
      }),
      paymentSummary: {
        overallAmount: session.overallTotal || 0,
        previousBalance,
        advanceAmount: totalPaid,
        balanceAmount: Math.max(0, Number((balance + previousBalance).toFixed(2))),
        partialPaid: totalPaid,
        status: paymentStatus,
        paymentDate: effectivePaymentDate,
        completedDate: effectivePaymentDate,
        paymentHistory: sortedHistory
      }
    }

    toast.dismiss(toastId)
    return await generateProfessionalPDF(documentData, action)
  } catch (error) {
    console.error("Failed to generate Sales PDF:", error)
    toast.dismiss(toastId)
    toast.error("Error generating document")
  }
}

export const generateSalesQuantityOnlyPDF = async (
  session: GroupedSaleSession,
  action: 'download' | 'print' | 'blob',
  lang: 'en' | 'te' = 'en',
  preloadedBills?: SalesBillBreakdown[]
): Promise<Blob | undefined> => {
  const toastId = toast.loading(
    lang === 'te' ? "క్వాంటిటీ స్టేట్‌మెంట్ PDF తయారవుతోంది..." : "Generating Quantity-Only PDF..."
  )
  try {
    let bills = preloadedBills
    if (!bills) {
      bills = await fetchSalesBillBreakdowns(session, lang)
    }

    const rawBuyerName = isValidFieldValue(session.raw_buyer_name)
      ? session.raw_buyer_name.trim()
      : (isValidFieldValue(session.buyer_name) ? session.buyer_name.trim() : 'Buyer')

    const documentData: QuantityOnlyPDFDocumentData = {
      title: "QUANTITY STATEMENT",
      subHeader: "NEAR VISSAKODERU BRIDGE, BHIMAVARAM[534201].",
      filename: `${rawBuyerName}_Quantity_Statement_${formatFilenameDate(session.date || session.payment_date)}.pdf`,
      bills: bills.map((bill) => {
        const cleanItems = (bill.items || [])
          .filter((item) => item && Number(item.quantity) > 0)
          .map((item) => ({
            name: String(item.name || '').trim(),
            quantity: Number(item.quantity),
            unit: (item.unit && item.unit.trim())
              ? item.unit.trim()
              : getItemUnit(item.name, 'sales', undefined, item.unit)
          }))

        return {
          buyerName: rawBuyerName,
          billNumber: isValidFieldValue(bill.invoiceNumber) ? bill.invoiceNumber.trim() : null,
          date: isValidFieldValue(bill.date) ? formatDate(bill.date) : formatDate(session.date),
          items: cleanItems
        }
      })
    }

    toast.dismiss(toastId)
    return await generateQuantityOnlyPDF(documentData, action)
  } catch (error) {
    console.error("Failed to generate Quantity-Only Sales PDF:", error)
    toast.dismiss(toastId)
    toast.error(lang === 'te' ? "PDF తయారీలో లోపం" : "Error generating Quantity-Only PDF")
  }
}

export const generateSalesBillPDF = async (
  session: GroupedSaleSession,
  action: 'download' | 'print' | 'blob',
  lang: 'en' | 'te' = 'en',
  preloadedBills?: SalesBillBreakdown[],
  format: SalesBillFormat = 'detailed'
): Promise<Blob | undefined> => {
  if (format === 'quantity_only') {
    return generateSalesQuantityOnlyPDF(session, action, lang, preloadedBills)
  }
  return generateSalesCombinedPDF(session, action, lang, preloadedBills)
}

export const shareSalesWhatsApp = async (
  session: GroupedSaleSession, 
  lang: 'en' | 'te' = 'en',
  preloadedBills?: SalesBillBreakdown[],
  format: SalesBillFormat = 'detailed'
) => {
  const toastId = toast.loading(
    lang === 'te' ? "షేర్ చేయడానికి PDF తయారవుతోంది..." : "Preparing PDF for sharing..."
  )
  try {
    const pdfBlob = await generateSalesBillPDF(session, 'blob', lang, preloadedBills, format)
    
    if (!pdfBlob) {
      toast.dismiss(toastId)
      toast.error(lang === 'te' ? "PDF తయారు చేయడంలో విఫలమైంది" : "Failed to generate PDF")
      return
    }

    const buyerForFilename = isValidFieldValue(session?.raw_buyer_name)
      ? session.raw_buyer_name.trim()
      : (isValidFieldValue(session?.buyer_name) ? session.buyer_name.trim() : 'Buyer')
    const datePart = formatFilenameDate(session.date || session.payment_date)
    const filename = format === 'quantity_only'
      ? `${buyerForFilename}_Quantity_Statement_${datePart}.pdf`
      : `${buyerForFilename}_${datePart}.pdf`

    const file = new File([pdfBlob], filename, { type: "application/pdf" })

    toast.dismiss(toastId)

    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file]
        })
      } catch (shareErr: any) {
        if (shareErr.name !== 'AbortError') {
          console.error("WhatsApp share failed:", shareErr)
          toast.error(lang === 'te' ? "షేరింగ్ విఫలమైంది. బదులుగా డౌన్‌లోడ్ చేస్తోంది." : "Sharing failed. Downloading selected PDF instead.")
          await generateSalesBillPDF(session, 'download', lang, preloadedBills, format)
        }
      }
    } else {
      await generateSalesBillPDF(session, 'download', lang, preloadedBills, format)
      toast.info(
        lang === 'te'
          ? "ఈ బ్రౌజర్‌లో వాట్సాప్‌కు నేరుగా PDF అటాచ్ చేయడం సాధ్యం కాదు. ఎంచుకున్న PDF డౌన్‌లోడ్ చేయబడింది — దయచేసి వాట్సాప్‌లో మాన్యువల్‌గా అటాచ్ చేసి పంపండి."
          : "Direct PDF attachment to WhatsApp is not supported in this browser. The selected PDF has been downloaded so you can attach and send it manually in WhatsApp.",
        { duration: 7000 }
      )
    }
  } catch (error) {
    console.error("Failed to share Sales PDF via WhatsApp:", error)
    toast.dismiss(toastId)
    toast.error(lang === 'te' ? "PDF షేర్ చేయడంలో లోపం" : "Error sharing PDF")
  }
}

