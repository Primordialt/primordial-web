"use client";
import { Product } from '@/lib/products';
import { motion } from 'framer-motion';
import { Cable, Package, Satellite, ShieldCheck } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

const categoryIcons = {
  Internet: Satellite,
  Networking: Cable,
  Security: ShieldCheck,
} as const;

function isLogoPlaceholder(src: string | undefined) {
  return !src || src.includes('/lobatan/logo');
}

/** Only follow a real https checkout. example.com is a documentation host, never a payment page. */
function checkoutUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:") return null;
    if (host === "example.com" || host.endsWith(".example.com")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export default function ProductCard({ product }: { product: Product }) {
  const checkout = checkoutUrl(product.paymentUrl);
  const handleBuy = () => {
    if (checkout) window.location.assign(checkout);
  };
  const CategoryIcon = categoryIcons[product.category as keyof typeof categoryIcons] ?? Package;
  const showLogo = isLogoPlaceholder(product.image);

  return (
    <motion.article
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      whileHover={{ scale: 1.02 }}
      className="relative rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-all duration-300 hover:shadow-lg"
    >
      <div className="pointer-events-none absolute -inset-px rounded-2xl bg-gradient-to-r from-pink-500/10 via-green-400/8 to-pink-500/4 opacity-0 transition-opacity hover:opacity-100" />

      <div className="flex items-start gap-4">
        <div className="flex h-20 w-20 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-brand-pink/10 to-brand-green/10 text-brand-pink">
          {showLogo ? (
            <CategoryIcon className="size-8" strokeWidth={1.5} aria-hidden />
          ) : (
            <Image src={product.image!} alt="" width={80} height={80} className="h-full w-full object-contain p-2" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-foreground">{product.category}</span>
            <div className="text-right">
              <div className="text-sm font-semibold text-foreground">{product.currency} {product.price}</div>
            </div>
          </div>

          <h3 className="mt-3 text-lg font-semibold text-foreground">{product.title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{product.description}</p>

          <div className="mt-4">
            {checkout ? (
              <Button
                type="button"
                onClick={handleBuy}
                variant="secondary"
                className="inline-flex items-center gap-2"
                aria-label={`Buy ${product.title}`}
              >
                Buy Now
              </Button>
            ) : (
              <Button asChild variant="secondary" className="inline-flex items-center gap-2">
                <Link href="/contact" aria-label={`Request ${product.title}`}>
                  Request this
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </motion.article>
  );
}
