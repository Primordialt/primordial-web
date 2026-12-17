"use client";

export default function CTASection() {
  return (
    <section className="bg-gradient-to-r from-[#071129] to-[#04101a] py-16 mt-12">
      <div className="max-w-6xl mx-auto px-6 text-center">
        <h2 className="text-2xl font-bold text-white sm:text-3xl">Need a Custom Technology Solution?</h2>
        <p className="mx-auto mt-3 max-w-2xl text-white/80">Looking for enterprise solutions or large-scale deployments? Speak with our experts and we&apos;ll tailor a solution for your business.</p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <a href="/contact" className="inline-flex items-center rounded-lg bg-gradient-to-r from-pink-500 to-green-400 px-5 py-3 font-medium text-white">Contact Sales</a>
          <a href="/contact" className="inline-flex items-center rounded-lg border border-white/30 bg-white/10 px-5 py-3 text-white">Talk to an Expert</a>
        </div>
      </div>
    </section>
  );
}
