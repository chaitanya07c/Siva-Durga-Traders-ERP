import "@fontsource/montserrat/latin-600.css"
import "@fontsource/montserrat/latin-800.css"
import logoName from "@/assets/logo-name.png"
import logoTagline from "@/assets/logo-tagline.png"
import { splitName } from "@/lib/business"
import { cn } from "@/lib/utils"

/**
 * A business's name in the lettering of the logo, `width` pixels wide. The bottle
 * beside it is the same for everyone. Siva Durga Traders keeps its drawn name.
 */
export function BusinessName({ name, width, tagline = false, className }: { name: string; width: number; tagline?: boolean; className?: string }) {
  const [first, second] = splitName(name || "Business name")
  const drawn = name === "Siva Durga Traders"
  // Long names go on two lines instead of becoming too small to read.
  const letters = first.length > 16 ? Math.max(Math.ceil(first.length * 0.6), ...first.split(" ").map(w => w.length)) : first.length
  const size = Math.min(width * 0.135, width / (letters * 0.8))
  const small = Math.min(width * 0.075, width / ((second.length || 1) * 1.15))

  return (
    <span className={cn("flex flex-col items-center gap-1 shrink-0", className)} style={{ width }}>
      {drawn ? (
        <img src={logoName} alt={name} width={768} height={170} className="w-full h-auto" />
      ) : (
        <span className="w-full flex flex-col items-center text-center text-[#0f4a33] dark:text-emerald-200" style={{ fontFamily: "Montserrat, sans-serif" }}>
          <span className="font-extrabold" style={{ fontSize: size, lineHeight: 1.05 }}>{first}</span>
          {second && (
            <span className="w-full flex items-center gap-1.5" style={{ marginTop: size * 0.2 }}>
              <span aria-hidden="true" className="flex-1 h-px bg-[#d19a2c]" />
              <span className="font-semibold" style={{ fontSize: small, lineHeight: 1, letterSpacing: "0.26em", marginRight: "-0.26em", paddingRight: "0.2em" }}>{second}</span>
              <span aria-hidden="true" className="flex-1 h-px bg-[#d19a2c]" />
            </span>
          )}
        </span>
      )}
      {tagline && <img src={logoTagline} alt="Empty Bottles & Recycling" width={560} height={37} className="h-auto" style={{ width: width * 0.814 }} />}
    </span>
  )
}
