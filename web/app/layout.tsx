import "./globals.css";
export const metadata = { title: "MarketSphere", description: "Multi-vendor marketplace" };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
