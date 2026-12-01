import type { Metadata } from "next"
import { Geist, Geist_Mono } from "next/font/google"
import { Toaster } from "sonner"
import "./globals.css"

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
})

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
})

export const metadata: Metadata = {
  title: { default: "Ledger — Mini ERP", template: "%s · Ledger" },
  description: "Inventory, customers, orders and invoicing with an AI operator.",
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <Toaster
          position="bottom-left"
          toastOptions={{
            classNames: {
              toast: "!rounded-md !border !border-border !bg-background !text-foreground !shadow-none !text-[13px]",
            },
          }}
        />
      </body>
    </html>
  )
}
