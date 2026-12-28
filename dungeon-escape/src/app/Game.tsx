"use client";

import { useEffect } from "react";

export function Game() {
  useEffect(() => {
    void import("../main");
  }, []);
  return null;
}