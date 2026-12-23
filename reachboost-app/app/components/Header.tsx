import Link from "next/link";

export default function Header() {
  return (
    <header className="bg-dark text-white p-3 d-flex justify-content-between align-items-center">
        <Link href="/" className="text-white text-decoration-none fs-4 fw-bold">
        🚀 ReachBoost
      </Link>
      <nav>
        <Link href="/" className="text-white text-decoration-none me-4">
          Home
        </Link>

        <Link href="/dashboard" className="text-white text-decoration-none me-4">
          Dashboard
        </Link>
      </nav>
      
    </header>
  );
}