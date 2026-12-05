import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "TripSphere — Find your somewhere",
  description: "Thoughtful stays for your next great escape.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
