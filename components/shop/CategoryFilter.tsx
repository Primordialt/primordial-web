"use client";
import React from 'react';

export default function CategoryFilter({
  categories,
  value,
  onChange,
}: {
  categories: string[];
  value: string;
  onChange: (c: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist" aria-label="Product categories">
      {categories.map((c) => (
        <button
          key={c}
          role="tab"
          aria-selected={value === c}
          onClick={() => onChange(c)}
          className={`rounded-full px-3 py-1 text-sm font-medium transition-all focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1 ${
            value === c
              ? 'bg-gradient-to-r from-pink-500 to-green-400 text-white'
              : 'border border-border bg-card text-foreground hover:bg-muted'
          }`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}
