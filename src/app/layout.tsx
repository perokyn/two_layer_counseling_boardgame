import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Along the Way | Counseling journeys",
  description: "A shared space for reflection, conversation, and discovery.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
