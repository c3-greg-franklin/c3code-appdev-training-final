/**
 * App-wide toast host (sonner). The embedded Agentix chat shows its notifications through `toast()` from
 * `sonner`, which needs exactly one mounted `<Toaster />`; it lives in `main.tsx`. Follows the app's dark mode
 * (the `.dark` class on `<html>`).
 */
import * as React from "react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { currentHostTheme } from "@/lib/themeMirror"

function useHostTheme(): "light" | "dark" {
  const [theme, setTheme] = React.useState<"light" | "dark">(currentHostTheme)
  React.useEffect(() => {
    const observer = new MutationObserver(() => setTheme(currentHostTheme()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => observer.disconnect()
  }, [])
  return theme
}

function Toaster(props: ToasterProps) {
  const theme = useHostTheme()
  return <Sonner theme={theme} className="toaster group" {...props} />
}

export { Toaster }
