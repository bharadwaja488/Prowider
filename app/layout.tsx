import "./style.css";
export const metadata = { title: "Prowider | Service enquiries" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header>
          <nav>
            <strong>Prowider</strong>
            <a href="/request-service">Request service</a>
            <a href="/dashboard">Dashboard</a>
            <a href="/test-tools">Test tools</a>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
