const express = require("express");
const { supabaseAdmin } = require("../config/supabase");
const { requireAuth } = require("../middleware/requireAuth");

const router = express.Router();

router.get("/", requireAuth, async (_req, res) => {
  try {
    const [
      productsResult,
      movementsResult,
      recentResult
    ] = await Promise.all([
      supabaseAdmin.from("products").select("id, quantity, reorder_level"),
      supabaseAdmin.from("stock_movements").select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("stock_movements")
        .select("id, movement_type, quantity, note, created_at, products(name)")
        .order("created_at", { ascending: false })
        .limit(5)
    ]);

    const error = productsResult.error || movementsResult.error || recentResult.error;
    if (error) throw error;

    const products = productsResult.data || [];
    const totalStock = products.reduce((sum, product) => sum + Number(product.quantity || 0), 0);
    const lowStock = products.filter(
      product => Number(product.quantity) <= Number(product.reorder_level)
    ).length;

    res.json({
      summary: {
        totalProducts: products.length,
        totalStock,
        lowStock,
        totalMovements: movementsResult.count || 0
      },
      recentMovements: recentResult.data || []
    });
  } catch (error) {
    console.error("Dashboard query failed:", error.message);
    res.status(500).json({ error: "Could not load dashboard data. Check database schema and configuration." });
  }
});

module.exports = router;
