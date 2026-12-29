import { Outlet, Link, useLocation } from "react-router-dom"
import { useState, useEffect } from "react"
import { LayoutDashboard, Store, ShoppingCart, Banknote, Users, FileText, Settings as SettingsIcon, Truck, CreditCard, Menu, X, Receipt, Boxes, LogOut } from "lucide-react"
import { cn } from "@/lib/utils"
import logoMark from "@/assets/logo-mark.png"
import { BusinessName } from "./BusinessLogo"
import { getBusiness } from "@/lib/business"
import { GlobalSearch } from "./GlobalSearch"
import { useAuth } from "@/lib/auth"

const navItems = [
  { name: "Dashboard", te: "డ్యాష్‌బోర్డ్", path: "/", icon: LayoutDashboard },
  { name: "Shop Details", te: "దుకాణం వివరాలు", path: "/shops", icon: Store },
  { name: "Purchasing", te: "కొనుగోళ్లు", path: "/purchasing", icon: ShoppingCart },
  { name: "Purchasing Payments", te: "కొనుగోళ్ల చెల్లింపులు", path: "/payments", icon: CreditCard },
  { name: "Loading", te: "లోడింగ్", path: "/loading", icon: Truck },
  { name: "Sales", te: "అమ్మకాలు", path: "/sales", icon: Banknote },
  { name: "Sales Payments", te: "అమ్మకాల చెల్లింపులు", path: "/sales-payments", icon: CreditCard },
  { name: "Workers", te: "పనివారు", path: "/workers", icon: Users },
  { name: "Expenses", te: "ఖర్చులు", path: "/expenses", icon: Receipt },
  { name: "Stock", te: "స్టాక్", path: "/stock", icon: Boxes },
  { name: "Reports", te: "నివేదికలు", path: "/reports", icon: FileText },
  { name: "Settings", te: "సెట్టింగులు", path: "/settings", icon: SettingsIcon },
]

export function Layout() {
  const location = useLocation()
  const { stopViewing, signOut } = useAuth()
  const business = getBusiness()?.name ?? ""
  const owner = (getBusiness()?.owner_name ?? "").split(" ")
  const [lang, setLang] = useState<"en" | "te">(
    () => (localStorage.getItem("app_lang") as "en" | "te") || "en"
  )
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  // Persist language
  useEffect(() => {
    localStorage.setItem("app_lang", lang)
  }, [lang])

  const accountFooter = (
    <div className="border-t p-3">
      <div className="px-3 pb-1 text-xs text-muted-foreground truncate" title={business}>{business}</div>
      <button
        onClick={signOut}
        className="w-full flex items-center px-3 py-2 text-sm font-medium rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <LogOut className="mr-3 h-5 w-5 flex-shrink-0" aria-hidden="true" />
        {lang === "te" ? "సైన్ అవుట్" : "Sign out"}
      </button>
    </div>
  )

  return (
    <div className="flex flex-col app-height">
    {stopViewing && (
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-amber-200 text-amber-950 px-4 py-1.5 text-sm" role="status">
        <span><b>{business}</b>: {lang === "te" ? "చూడడం మాత్రమే" : "view only"}</span>
        <button onClick={stopViewing} className="font-semibold underline py-1">
          {lang === "te" ? "అడ్మిన్ పేజీకి తిరిగి వెళ్ళండి" : "Back to admin page"}
        </button>
      </div>
    )}
    <div className="flex flex-1 min-h-0 overflow-hidden bg-background">
      {/* Desktop Sidebar */}
      <div className="w-64 flex-shrink-0 border-r bg-card hidden md:flex flex-col">
        <div className="h-16 flex items-center gap-2.5 px-4 border-b">
          <img src={logoMark} alt="" width={236} height={480} className="h-11 w-auto shrink-0" />
          <h1><BusinessName name={business} width={172} tagline /></h1>
        </div>
        
        {/* Welcome Section */}
        <div className="px-6 py-4 border-b bg-muted/10">
          <div className="text-sm text-muted-foreground">Welcome,</div>
          <div className="mt-2" />
          <div className="flex flex-col items-start text-sm font-semibold text-foreground">
            <span>{owner[0]}</span>
              <span>{owner.slice(1).join(" ")}</span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4">
          <nav className="px-3 space-y-1">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path
              return (
                <Link
                  key={item.name}
                  to={item.path}
                  className={cn(
                    "group flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors",
                    isActive 
                      ? "bg-primary text-primary-foreground" 
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <item.icon
                    className={cn(
                      "mr-3 flex-shrink-0 h-5 w-5",
                      isActive ? "text-primary-foreground" : "text-muted-foreground group-hover:text-foreground"
                    )}
                    aria-hidden="true"
                  />
                  {lang === "te" ? item.te : item.name}
                </Link>
              )
            })}
          </nav>
        </div>
        {accountFooter}
      </div>

      {/* Mobile Sidebar Drawer */}
      <div className={cn(
        "fixed inset-0 z-50 md:hidden transition-opacity duration-300",
        isSidebarOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
      )}>
        {/* Backdrop overlay */}
        <div 
          className="absolute inset-0 bg-black/50" 
          onClick={() => setIsSidebarOpen(false)}
        />
        {/* Drawer Content */}
        <div className={cn(
          "absolute top-0 bottom-0 left-0 w-64 bg-card border-r flex flex-col transition-transform duration-300 ease-in-out transform",
          isSidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}>
          {/* Drawer Header */}
          <div className="h-16 flex items-center justify-between gap-2 px-3 border-b">
            <div className="flex items-center gap-2 min-w-0">
              <img src={logoMark} alt="" width={236} height={480} className="h-11 w-auto shrink-0" />
              <h1><BusinessName name={business} width={168} tagline /></h1>
            </div>
            <button 
              onClick={() => setIsSidebarOpen(false)}
              className="text-muted-foreground hover:text-foreground p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Welcome Section */}
          <div className="px-6 py-4 border-b bg-muted/10">
            <div className="text-sm text-muted-foreground">Welcome,</div>
            <div className="mt-2" />
            <div className="flex flex-col items-start text-sm font-semibold text-foreground">
              <span>{owner[0]}</span>
              <span>{owner.slice(1).join(" ")}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto py-4">
            <nav className="px-3 space-y-1">
              {navItems.map((item) => {
                const isActive = location.pathname === item.path
                return (
                  <Link
                    key={item.name}
                    to={item.path}
                    onClick={() => setIsSidebarOpen(false)}
                    className={cn(
                      "group flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors",
                      isActive 
                        ? "bg-primary text-primary-foreground" 
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <item.icon
                      className={cn(
                        "mr-3 flex-shrink-0 h-5 w-5",
                        isActive ? "text-primary-foreground" : "text-muted-foreground group-hover:text-foreground"
                      )}
                      aria-hidden="true"
                    />
                    {lang === "te" ? item.te : item.name}
                  </Link>
                )
              })}
            </nav>
          </div>
          {accountFooter}
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Global Header */}
        <header className="max-sm:relative h-16 border-b bg-card flex items-center justify-between px-4 md:px-6 shrink-0 gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 shrink-0 md:hidden">
            <button 
              onClick={() => setIsSidebarOpen(true)}
              className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="w-6 h-6" />
            </button>
            {/* On phones the logo and name sit in the middle of the screen */}
            <div className="flex items-center gap-2 sm:gap-3 max-sm:absolute max-sm:left-1/2 max-sm:-translate-x-1/2">
              <img src={logoMark} alt="" width={236} height={480} className="h-8 sm:h-9 w-auto shrink-0" />
              <BusinessName name={business} width={132} />
            </div>
          </div>

          <GlobalSearch lang={lang} />
          <div className="hidden sm:flex flex-col items-start text-xs shrink-0 md:hidden">
            <span className="text-muted-foreground">Welcome,</span>
            <span className="mt-1" />
            <div className="flex flex-col items-start font-semibold text-foreground">
              <span>{owner[0]}</span>
              <span>{owner.slice(1).join(" ")}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-auto p-4 md:p-6 bg-muted/20">
          {/* A new key reopens the page so that it reads the filter chosen in the search bar */}
          <Outlet key={location.state?.searchId} context={{ lang, setLang }} />
        </main>
      </div>
    </div>
    </div>
  )
}
