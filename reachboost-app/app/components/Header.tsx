import Link from "next/link";

export default function Header() {
  return (
    <header className="d-flex justify-content-between align-items-center px-4 py-2 border-bottom bg-white" style={{color:"#252c28",minHeight:56}}>
      <Link href="/" className="d-flex align-items-center gap-2 text-decoration-none fw-bold fs-5" style={{color:"#252c28"}}>
        <svg width="32" height="32" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="5" y="29" width="9" height="14" rx="3" fill="#176b54"/><rect x="19" y="19" width="9" height="24" rx="3" fill="#176b54"/><rect x="33" y="5" width="9" height="38" rx="3" fill="#176b54"/><circle cx="9.5" cy="18" r="4" fill="#c4a16b"/><circle cx="23.5" cy="8" r="4" fill="#c4a16b"/></svg><span>Reach<span style={{color:"#176b54"}}>Boost</span></span>
      </Link>
      <nav className="d-flex gap-4 small"><Link href="/" className="text-decoration-none text-secondary">Home</Link><Link href="/dashboard" className="text-decoration-none fw-semibold" style={{color:"#176b54"}}>Dashboard</Link></nav>
    </header>
  );
}
