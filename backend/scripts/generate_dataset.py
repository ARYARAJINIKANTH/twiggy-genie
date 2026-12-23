#!/usr/bin/env python3
"""Twiggy Genie dataset generator (seeded, reproducible).

Generates a spec-matching dataset:
  - 120 restaurants
  - 3,000 dishes (25 per restaurant)
  - 40 sample user intents with expected outcomes

Output (dataset/):
  restaurants.json / restaurants.csv
  dishes.json / dishes.csv
  intents.json
  README.md

Re-run any time:  python scripts/generate_dataset.py
The import script (import_dataset.py) loads these files into the database.
Swap in the official ZIP later by replacing these files — the importer
accepts the same schema.
"""
from __future__ import annotations

import csv
import json
import random
from pathlib import Path

SEED = 20261221
rng = random.Random(SEED)

OUT = Path(__file__).resolve().parents[2] / "dataset"

CITIES = ["Chennai", "Coimbatore", "Bengaluru", "Mumbai", "Delhi", "Hyderabad"]
AREAS = {
    "Chennai": ["Anna Nagar", "Velachery", "Adyar", "T. Nagar", "OMR", "Guindy", "Porur", "Tambaram"],
    "Coimbatore": ["RS Puram", "Peelamedu", "Saibaba Colony", "Race Course", "Gandhipuram", "Ukkadam"],
    "Bengaluru": ["Koramangala", "Indiranagar", "HSR Layout", "Whitefield", "JP Nagar", "Malleshwaram"],
    "Mumbai": ["Andheri West", "Bandra", "Powai", "Thane", "Borivali", "Dadar"],
    "Delhi": ["Connaught Place", "Hauz Khas", "Karol Bagh", "Rohini", "Lajpat Nagar", "Dwarka"],
    "Hyderabad": ["Hitech City", "Banjara Hills", "Kondapur", "Secunderabad", "Ameerpet", "Gachibowli"],
}

CUISINES = [
    "North Indian", "South Indian", "Chinese", "Biryani", "Pizza", "Burger",
    "Thai", "Continental", "Chaat", "Bakery", "Healthy", "Mughlai",
]

# (name, is_veg, is_jain, is_eggetarian, spice, allergens, price_range, prep_range)
DISH_BANK: dict[str, list[tuple]] = {
    "North Indian": [
        ("Paneer Butter Masala", True, True, True, "medium", ["dairy"], (220, 320), (15, 25)),
        ("Dal Tadka", True, True, True, "medium", ["dairy"], (160, 240), (12, 20)),
        ("Butter Chicken", False, False, False, "medium", ["dairy"], (280, 380), (20, 30)),
        ("Chicken Curry", False, False, False, "spicy", [], (240, 340), (20, 30)),
        ("Mutton Rogan Josh", False, False, False, "spicy", [], (380, 480), (30, 45)),
        ("Aloo Gobi", True, True, True, "medium", [], (150, 220), (12, 20)),
        ("Chole Bhature", True, True, True, "medium", ["gluten"], (140, 210), (10, 18)),
        ("Palak Paneer", True, True, True, "mild", ["dairy"], (200, 290), (15, 22)),
        ("Tandoori Chicken", False, False, False, "spicy", ["dairy"], (300, 420), (25, 35)),
        ("Chicken Tikka Masala", False, False, False, "medium", ["dairy"], (270, 360), (20, 30)),
        ("Baingan Bharta", True, True, True, "medium", [], (150, 220), (12, 20)),
        ("Mix Veg Handi", True, True, True, "mild", [], (170, 250), (12, 20)),
        ("Egg Curry", False, False, True, "medium", ["egg"], (180, 260), (15, 25)),
        ("Chicken Korma", False, False, False, "mild", ["dairy", "tree_nut"], (260, 350), (20, 30)),
        ("Paneer Tikka", True, True, True, "spicy", ["dairy"], (240, 330), (15, 25)),
        ("Jeera Rice", True, True, True, "mild", ["dairy"], (120, 180), (8, 15)),
        ("Naan Basket (4 pc)", True, True, True, "mild", ["gluten", "dairy"], (90, 140), (5, 10)),
        ("Garlic Naan", True, True, True, "mild", ["gluten", "dairy"], (60, 90), (5, 10)),
        ("Chicken 65", False, False, False, "extra_spicy", [], (220, 300), (15, 25)),
        ("Veg Biryani", True, True, True, "medium", [], (180, 260), (20, 30)),
        ("Chicken Biryani", False, False, False, "spicy", [], (220, 320), (20, 35)),
        ("Mutton Biryani", False, False, False, "spicy", [], (320, 440), (30, 45)),
        ("Egg Biryani", False, False, True, "medium", ["egg"], (170, 250), (18, 28)),
        ("Raita", True, True, True, "mild", ["dairy"], (60, 100), (3, 8)),
        ("Gulab Jamun (4 pc)", True, True, True, "mild", ["dairy", "gluten"], (90, 140), (5, 10)),
    ],
    "South Indian": [
        ("Masala Dosa", True, True, True, "medium", [], (90, 150), (8, 15)),
        ("Idli Sambar (4 pc)", True, True, True, "mild", [], (70, 120), (8, 12)),
        ("Medu Vada (4 pc)", True, True, True, "medium", [], (70, 110), (8, 12)),
        ("Pongal", True, True, True, "mild", ["dairy"], (90, 140), (10, 18)),
        ("Uttapam", True, True, True, "medium", [], (100, 160), (10, 18)),
        ("Rava Dosa", True, True, True, "medium", [], (110, 170), (10, 18)),
        ("Appam with Veg Stew", True, True, True, "medium", ["dairy"], (160, 240), (15, 25)),
        ("Chicken Chettinad", False, False, False, "extra_spicy", [], (240, 340), (20, 30)),
        ("Mutton Chettinad", False, False, False, "extra_spicy", [], (340, 460), (30, 45)),
        ("Fish Curry Meal", False, False, False, "spicy", ["shellfish"], (260, 360), (20, 30)),
        ("Egg Masala", False, False, True, "spicy", ["egg"], (150, 220), (12, 20)),
        ("Filter Coffee", True, True, True, "mild", ["dairy"], (40, 80), (3, 6)),
        ("Banana Bajji", True, True, True, "medium", ["gluten"], (70, 110), (8, 12)),
        ("Parotta (2 pc)", True, True, True, "medium", ["gluten"], (80, 130), (10, 16)),
        ("Kothu Parotta Veg", True, True, True, "spicy", ["gluten", "egg"], (150, 220), (15, 25)),
        ("Kothu Parotta Chicken", False, False, False, "spicy", ["gluten", "egg"], (200, 290), (15, 25)),
        ("Curd Rice", True, True, True, "mild", ["dairy"], (80, 130), (5, 10)),
        ("Lemon Rice", True, True, True, "mild", ["peanut"], (90, 140), (8, 14)),
        ("Tomato Bath", True, True, True, "medium", [], (90, 140), (8, 14)),
        ("Bisi Bele Bath", True, True, True, "medium", ["peanut"], (100, 150), (10, 18)),
        ("Neer Dosa", True, True, True, "mild", ["dairy"], (90, 140), (8, 14)),
        ("Chicken Curry South Style", False, False, False, "spicy", [], (230, 330), (20, 30)),
        ("Veg Kurma", True, True, True, "medium", ["dairy"], (150, 220), (12, 20)),
        ("Sundal", True, True, True, "medium", ["peanut"], (60, 100), (5, 10)),
        ("Payasam", True, True, True, "mild", ["dairy", "tree_nut"], (80, 130), (5, 10)),
    ],
    "Chinese": [
        ("Hakka Noodles Veg", True, True, True, "medium", ["gluten", "soy"], (140, 210), (12, 20)),
        ("Hakka Noodles Chicken", False, False, False, "medium", ["gluten", "soy", "egg"], (180, 260), (12, 20)),
        ("Schezwan Fried Rice", True, True, True, "spicy", ["soy"], (150, 220), (12, 20)),
        ("Chicken Fried Rice", False, False, False, "medium", ["gluten", "soy", "egg"], (170, 250), (12, 20)),
        ("Veg Manchurian", True, True, True, "medium", ["gluten", "soy"], (160, 240), (15, 25)),
        ("Chicken Manchurian", False, False, False, "spicy", ["gluten", "soy", "egg"], (200, 290), (15, 25)),
        ("Chilli Paneer Dry", True, True, True, "spicy", ["soy"], (200, 290), (15, 25)),
        ("Chilli Chicken Dry", False, False, False, "extra_spicy", ["soy", "egg"], (220, 320), (15, 25)),
        ("Gobi Manchurian", True, True, True, "spicy", ["gluten", "soy"], (150, 220), (12, 20)),
        ("Spring Rolls Veg (6 pc)", True, True, True, "mild", ["gluten", "soy"], (120, 180), (10, 18)),
        ("Chicken Momos (8 pc)", False, False, False, "medium", ["gluten", "soy"], (140, 210), (12, 20)),
        ("Veg Momos (8 pc)", True, True, True, "medium", ["gluten", "soy"], (110, 170), (12, 20)),
        ("Paneer Momos (8 pc)", True, True, True, "medium", ["gluten", "soy", "dairy"], (140, 200), (12, 20)),
        ("Hot & Sour Soup", True, True, True, "medium", ["soy"], (90, 140), (8, 12)),
        ("Manchow Soup", True, True, True, "medium", ["gluten", "soy"], (90, 140), (8, 12)),
        ("Chicken Soup", False, False, False, "mild", [], (110, 170), (10, 15)),
        ("Kung Pao Chicken", False, False, False, "spicy", ["peanut", "soy"], (240, 340), (18, 28)),
        ("Mapo Tofu", True, True, True, "extra_spicy", ["soy"], (200, 290), (15, 25)),
        ("Sweet Corn Chicken", False, False, False, "mild", ["soy", "egg"], (190, 270), (12, 20)),
        ("Burnt Garlic Rice", True, True, True, "medium", ["soy"], (140, 200), (10, 18)),
        ("Schezwan Noodles", True, True, True, "extra_spicy", ["gluten", "soy"], (150, 220), (12, 20)),
        ("Chicken Lollipop (6 pc)", False, False, False, "spicy", ["gluten", "egg"], (190, 270), (15, 25)),
        ("Veg Dumplings (6 pc)", True, True, True, "mild", ["gluten", "soy"], (130, 190), (12, 20)),
        ("Chilli Garlic Noodles", True, True, True, "spicy", ["gluten", "soy"], (150, 220), (12, 20)),
        ("Mango Pudding", True, True, True, "mild", ["dairy"], (90, 140), (5, 10)),
    ],
    "Biryani": [
        ("Hyderabadi Chicken Dum Biryani", False, False, False, "spicy", [], (220, 320), (25, 40)),
        ("Mutton Dum Biryani", False, False, False, "spicy", [], (320, 440), (35, 50)),
        ("Veg Dum Biryani", True, True, True, "medium", [], (180, 260), (22, 35)),
        ("Egg Biryani", False, False, True, "medium", ["egg"], (170, 250), (20, 32)),
        ("Paneer Biryani", True, True, True, "medium", ["dairy"], (200, 290), (22, 35)),
        ("Chicken 65 Biryani", False, False, False, "extra_spicy", [], (240, 340), (25, 40)),
        ("Family Chicken Biryani (Serves 4)", False, False, False, "spicy", [], (699, 899), (40, 60)),
        ("Family Veg Biryani (Serves 4)", True, True, True, "medium", [], (549, 749), (40, 60)),
        ("Mirchi ka Salan", True, True, True, "spicy", ["peanut"], (120, 180), (10, 18)),
        ("Raita", True, True, True, "mild", ["dairy"], (60, 100), (3, 8)),
        ("Double ka Meetha", True, True, True, "mild", ["dairy", "gluten"], (90, 140), (5, 10)),
        ("Chicken Tikka Biryani", False, False, False, "medium", ["dairy"], (240, 340), (25, 40)),
        ("Mushroom Biryani", True, True, True, "medium", [], (190, 270), (22, 35)),
        ("Keema Biryani", False, False, False, "spicy", [], (300, 420), (30, 45)),
        ("Prawn Biryani", False, False, False, "spicy", ["shellfish"], (320, 440), (28, 42)),
        ("Fish Biryani", False, False, False, "medium", ["shellfish"], (300, 420), (28, 42)),
        ("Aloo Biryani", True, True, True, "medium", [], (160, 240), (20, 32)),
        ("Subz Biryani", True, True, True, "medium", [], (180, 260), (22, 35)),
        ("Chicken Fry Biryani", False, False, False, "spicy", [], (230, 330), (25, 40)),
        ("Gongura Chicken Biryani", False, False, False, "extra_spicy", [], (240, 340), (25, 40)),
        ("Seeraga Samba Mutton Biryani", False, False, False, "spicy", [], (340, 460), (35, 50)),
        ("Seeraga Samba Veg Biryani", True, True, True, "medium", [], (190, 270), (22, 35)),
        ("Chicken Kebab Biryani", False, False, False, "medium", [], (250, 350), (25, 40)),
        ("Egg Masala Biryani", False, False, True, "spicy", ["egg"], (180, 260), (22, 35)),
        ("Kulfi", True, True, True, "mild", ["dairy", "tree_nut"], (90, 140), (5, 10)),
    ],
    "Pizza": [
        ("Margherita", True, True, True, "mild", ["gluten", "dairy"], (199, 299), (15, 25)),
        ("Farm House Veg", True, True, True, "medium", ["gluten", "dairy"], (299, 429), (18, 28)),
        ("Paneer Tikka Pizza", True, True, True, "spicy", ["gluten", "dairy"], (329, 459), (18, 28)),
        ("Chicken Tikka Pizza", False, False, False, "spicy", ["gluten", "dairy"], (349, 479), (18, 28)),
        ("BBQ Chicken Pizza", False, False, False, "medium", ["gluten", "dairy"], (349, 479), (18, 28)),
        ("Pepperoni Pizza", False, False, False, "medium", ["gluten", "dairy"], (399, 549), (18, 28)),
        ("Cheese Burst Veg", True, True, True, "mild", ["gluten", "dairy"], (349, 479), (18, 28)),
        ("Peri Peri Chicken Pizza", False, False, False, "extra_spicy", ["gluten", "dairy"], (349, 479), (18, 28)),
        ("Mushroom Cheese Pizza", True, True, True, "mild", ["gluten", "dairy"], (299, 429), (18, 28)),
        ("Corn Cheese Pizza", True, True, True, "mild", ["gluten", "dairy"], (279, 399), (18, 28)),
        ("Jain Pizza", True, True, True, "mild", ["gluten", "dairy"], (299, 429), (18, 28)),
        ("Garlic Breadsticks", True, True, True, "mild", ["gluten", "dairy"], (99, 149), (8, 14)),
        ("Cheesy Garlic Bread", True, True, True, "mild", ["gluten", "dairy"], (129, 189), (8, 14)),
        ("Chicken Wings (6 pc)", False, False, False, "spicy", ["dairy"], (199, 289), (15, 25)),
        ("Veggie Supreme", True, True, True, "medium", ["gluten", "dairy"], (299, 429), (18, 28)),
        ("Spicy Paneer Pizza", True, True, True, "extra_spicy", ["gluten", "dairy"], (329, 459), (18, 28)),
        ("Tandoori Chicken Pizza", False, False, False, "spicy", ["gluten", "dairy"], (369, 499), (18, 28)),
        ("Cheese Corn Pizza", True, True, True, "mild", ["gluten", "dairy"], (279, 399), (18, 28)),
        ("Double Cheese Margherita", True, True, True, "mild", ["gluten", "dairy"], (329, 459), (18, 28)),
        ("Chicken Sausage Pizza", False, False, False, "medium", ["gluten", "dairy"], (349, 479), (18, 28)),
        ("Pesto Veggie Pizza", True, True, True, "mild", ["gluten", "dairy", "tree_nut"], (329, 459), (18, 28)),
        ("Hawaiian Chicken Pizza", False, False, False, "mild", ["gluten", "dairy"], (349, 479), (18, 28)),
        ("Mexican Veg Pizza", True, True, True, "spicy", ["gluten", "dairy"], (299, 429), (18, 28)),
        ("Choco Lava Cake (2 pc)", True, True, True, "mild", ["gluten", "dairy", "egg"], (79, 119), (5, 10)),
        ("Cold Drink 250ml", True, True, True, "mild", [], (40, 60), (1, 3)),
    ],
    "Burger": [
        ("Classic Veg Burger", True, True, True, "mild", ["gluten"], (99, 159), (10, 18)),
        ("Paneer Crunch Burger", True, True, True, "medium", ["gluten", "dairy"], (129, 199), (10, 18)),
        ("Chicken Zinger Burger", False, False, False, "spicy", ["gluten", "egg"], (149, 229), (10, 18)),
        ("Chicken Cheese Burger", False, False, False, "medium", ["gluten", "dairy"], (159, 239), (10, 18)),
        ("Double Chicken Burger", False, False, False, "medium", ["gluten", "dairy"], (219, 319), (12, 20)),
        ("Peri Peri Chicken Burger", False, False, False, "extra_spicy", ["gluten"], (159, 239), (10, 18)),
        ("Aloo Tikki Burger", True, True, True, "medium", ["gluten"], (79, 129), (8, 14)),
        ("Mushroom Swiss Burger", True, True, True, "mild", ["gluten", "dairy"], (149, 219), (10, 18)),
        ("BBQ Chicken Burger", False, False, False, "medium", ["gluten", "dairy"], (169, 249), (10, 18)),
        ("Egg Mayo Burger", False, False, True, "mild", ["gluten", "egg"], (99, 159), (8, 14)),
        ("Jain Burger", True, True, True, "mild", ["gluten"], (119, 179), (10, 18)),
        ("French Fries Peri Peri", True, True, True, "spicy", [], (79, 129), (6, 12)),
        ("Cheese Loaded Fries", True, True, True, "mild", ["dairy"], (129, 189), (8, 14)),
        ("Chicken Popcorn (8 pc)", False, False, False, "medium", ["gluten", "egg"], (129, 189), (10, 16)),
        ("Veg Nuggets (6 pc)", True, True, True, "mild", ["gluten"], (119, 179), (10, 16)),
        ("Chicken Strips (4 pc)", False, False, False, "medium", ["gluten", "egg"], (149, 219), (10, 16)),
        ("Cold Coffee", True, True, True, "mild", ["dairy"], (99, 149), (5, 10)),
        ("Virgin Mint Mojito", True, True, True, "mild", [], (89, 139), (5, 10)),
        ("Chicken Kebab Burger", False, False, False, "spicy", ["gluten", "dairy"], (169, 249), (12, 20)),
        ("Paneer Tikka Burger", True, True, True, "spicy", ["gluten", "dairy"], (149, 219), (10, 18)),
        ("Double Veg Burger", True, True, True, "medium", ["gluten", "dairy"], (149, 219), (10, 18)),
        ("Chicken Mayo Burger", False, False, False, "mild", ["gluten", "egg"], (139, 209), (10, 18)),
        ("Cheese Corn Burger", True, True, True, "mild", ["gluten", "dairy"], (129, 199), (10, 18)),
        ("Onion Rings (8 pc)", True, True, True, "mild", ["gluten"], (99, 149), (8, 14)),
        ("Brownie with Ice Cream", True, True, True, "mild", ["gluten", "dairy", "egg"], (119, 179), (6, 12)),
    ],
    "Thai": [
        ("Pad Thai Veg", True, True, True, "medium", ["peanut", "soy", "egg"], (219, 319), (15, 25)),
        ("Pad Thai Chicken", False, False, False, "medium", ["peanut", "soy", "egg"], (249, 349), (15, 25)),
        ("Green Curry Veg", True, True, True, "spicy", ["dairy"], (229, 329), (18, 28)),
        ("Green Curry Chicken", False, False, False, "spicy", ["dairy"], (259, 359), (18, 28)),
        ("Red Curry Chicken", False, False, False, "extra_spicy", ["dairy"], (259, 359), (18, 28)),
        ("Massaman Curry Veg", True, True, True, "medium", ["peanut", "dairy"], (229, 329), (18, 28)),
        ("Tom Yum Soup Veg", True, True, True, "spicy", ["soy"], (129, 189), (10, 16)),
        ("Tom Yum Soup Chicken", False, False, False, "spicy", ["soy"], (149, 219), (10, 16)),
        ("Thai Fried Rice Veg", True, True, True, "medium", ["soy"], (179, 259), (12, 20)),
        ("Thai Fried Rice Chicken", False, False, False, "medium", ["soy", "egg"], (199, 289), (12, 20)),
        ("Basil Chicken Rice", False, False, False, "extra_spicy", ["soy"], (219, 319), (15, 25)),
        ("Spring Rolls Chicken (6 pc)", False, False, False, "mild", ["gluten", "soy"], (159, 229), (12, 20)),
        ("Satay Chicken (4 pc)", False, False, False, "medium", ["peanut"], (229, 329), (18, 28)),
        ("Tofu Stir Fry", True, True, True, "medium", ["soy"], (199, 289), (15, 25)),
        ("Pineapple Fried Rice", True, True, True, "mild", ["soy", "egg"], (199, 289), (12, 20)),
        ("Coconut Rice", True, True, True, "mild", ["dairy"], (149, 219), (10, 16)),
        ("Mango Sticky Rice", True, True, True, "mild", ["dairy"], (149, 219), (8, 14)),
        ("Thai Iced Tea", True, True, True, "mild", ["dairy"], (99, 149), (5, 10)),
        ("Crispy Fish Thai Style", False, False, False, "spicy", ["shellfish", "soy"], (279, 389), (18, 28)),
        ("Drunken Noodles Veg", True, True, True, "extra_spicy", ["gluten", "soy"], (199, 289), (15, 25)),
        ("Drunken Noodles Chicken", False, False, False, "extra_spicy", ["gluten", "soy", "egg"], (229, 329), (15, 25)),
        ("Thai Basil Tofu", True, True, True, "spicy", ["soy"], (199, 289), (15, 25)),
        ("Chicken Dumplings (6 pc)", False, False, False, "medium", ["gluten", "soy"], (169, 249), (12, 20)),
        ("Veg Dumplings (6 pc)", True, True, True, "medium", ["gluten", "soy"], (149, 219), (12, 20)),
        ("Coconut Ice Cream", True, True, True, "mild", ["dairy"], (99, 149), (5, 10)),
    ],
    "Continental": [
        ("Grilled Chicken Steak", False, False, False, "medium", ["dairy"], (299, 429), (20, 32)),
        ("Paneer Steak", True, True, True, "medium", ["dairy"], (249, 359), (18, 28)),
        ("Alfredo Pasta Veg", True, True, True, "mild", ["gluten", "dairy"], (199, 289), (15, 25)),
        ("Alfredo Pasta Chicken", False, False, False, "mild", ["gluten", "dairy"], (229, 329), (15, 25)),
        ("Arrabbiata Pasta Veg", True, True, True, "spicy", ["gluten"], (189, 279), (15, 25)),
        ("Arrabbiata Pasta Chicken", False, False, False, "spicy", ["gluten"], (219, 319), (15, 25)),
        ("Pesto Pasta Veg", True, True, True, "mild", ["gluten", "dairy", "tree_nut"], (219, 319), (15, 25)),
        ("Mac and Cheese", True, True, True, "mild", ["gluten", "dairy"], (179, 259), (12, 20)),
        ("Grilled Fish", False, False, False, "mild", ["shellfish", "dairy"], (329, 459), (20, 32)),
        ("Chicken Lasagna", False, False, False, "medium", ["gluten", "dairy", "egg"], (249, 359), (20, 32)),
        ("Veg Lasagna", True, True, True, "medium", ["gluten", "dairy", "egg"], (229, 329), (20, 32)),
        ("Risotto Veg", True, True, True, "mild", ["dairy"], (229, 329), (20, 32)),
        ("Risotto Chicken", False, False, False, "mild", ["dairy"], (259, 359), (20, 32)),
        ("Caesar Salad Veg", True, True, True, "mild", ["egg", "dairy"], (149, 219), (8, 14)),
        ("Caesar Salad Chicken", False, False, False, "mild", ["egg", "dairy"], (179, 259), (8, 14)),
        ("Greek Salad", True, True, True, "mild", ["dairy"], (149, 219), (8, 14)),
        ("Garlic Bread", True, True, True, "mild", ["gluten", "dairy"], (99, 149), (6, 12)),
        ("Bruschetta", True, True, True, "mild", ["gluten"], (129, 189), (8, 14)),
        ("Chicken Wings BBQ (6 pc)", False, False, False, "medium", ["dairy"], (219, 319), (15, 25)),
        ("Mashed Potatoes", True, True, True, "mild", ["dairy"], (99, 149), (8, 14)),
        ("Grilled Vegetables", True, True, True, "mild", [], (149, 219), (12, 20)),
        ("Chicken Sandwich", False, False, False, "medium", ["gluten", "egg"], (129, 189), (8, 14)),
        ("Grilled Cheese Sandwich", True, True, True, "mild", ["gluten", "dairy"], (119, 179), (8, 14)),
        ("Tiramisu", True, True, True, "mild", ["gluten", "dairy", "egg"], (149, 219), (5, 10)),
        ("Cold Coffee Frappe", True, True, True, "mild", ["dairy"], (119, 179), (5, 10)),
    ],
    "Chaat": [
        ("Pani Puri (8 pc)", True, True, True, "spicy", ["gluten"], (60, 100), (5, 10)),
        ("Bhel Puri", True, True, True, "medium", ["peanut"], (70, 110), (5, 10)),
        ("Sev Puri", True, True, True, "medium", ["gluten", "peanut"], (80, 120), (5, 10)),
        ("Dahi Puri", True, True, True, "mild", ["gluten", "dairy"], (90, 130), (5, 10)),
        ("Papdi Chaat", True, True, True, "medium", ["gluten", "dairy"], (90, 130), (5, 10)),
        ("Aloo Tikki Chaat", True, True, True, "medium", ["dairy"], (90, 140), (8, 14)),
        ("Samosa (2 pc)", True, True, True, "medium", ["gluten"], (50, 90), (5, 10)),
        ("Pav Bhaji", True, True, True, "spicy", ["gluten", "dairy"], (120, 180), (12, 20)),
        ("Vada Pav", True, True, True, "spicy", ["gluten"], (40, 70), (5, 10)),
        ("Dabeli", True, True, True, "medium", ["gluten", "peanut"], (50, 90), (5, 10)),
        ("Masala Vadai", True, True, True, "spicy", [], (60, 100), (8, 14)),
        ("Kachori (2 pc)", True, True, True, "medium", ["gluten"], (60, 100), (5, 10)),
        ("Dhokla (4 pc)", True, True, True, "mild", [], (70, 110), (6, 12)),
        ("Handvo", True, True, True, "medium", ["peanut"], (80, 120), (8, 14)),
        ("Ragda Pattice", True, True, True, "medium", ["dairy"], (90, 140), (8, 14)),
        ("Cheese Pav Bhaji", True, True, True, "spicy", ["gluten", "dairy"], (150, 220), (12, 20)),
        ("Bombay Sandwich", True, True, True, "medium", ["gluten"], (90, 140), (8, 14)),
        ("Masala Papad", True, True, True, "spicy", [], (40, 70), (3, 6)),
        ("Roasted Papad", True, True, True, "mild", [], (30, 50), (3, 6)),
        ("Chole Tikki", True, True, True, "medium", ["dairy"], (90, 140), (8, 14)),
        ("Jain Bhel Puri", True, True, True, "medium", ["peanut"], (80, 120), (5, 10)),
        ("Jain Pani Puri", True, True, True, "spicy", ["gluten"], (70, 110), (5, 10)),
        ("Masala Chai", True, True, True, "mild", ["dairy"], (30, 60), (3, 6)),
        ("Sweet Lassi", True, True, True, "mild", ["dairy"], (70, 110), (3, 6)),
        ("Jigarthanda", True, True, True, "mild", ["dairy", "tree_nut"], (90, 140), (5, 10)),
    ],
    "Bakery": [
        ("Butter Croissant", True, True, True, "mild", ["gluten", "dairy", "egg"], (79, 119), (5, 10)),
        ("Choco Chip Muffin", True, True, True, "mild", ["gluten", "dairy", "egg"], (69, 109), (5, 10)),
        ("Blueberry Muffin", True, True, True, "mild", ["gluten", "dairy", "egg"], (79, 119), (5, 10)),
        ("Banana Bread Slice", True, True, True, "mild", ["gluten", "dairy", "egg"], (59, 99), (5, 10)),
        ("Cinnamon Roll", True, True, True, "mild", ["gluten", "dairy", "egg"], (89, 139), (8, 14)),
        ("Chicken Puff", False, False, False, "medium", ["gluten", "egg"], (59, 99), (5, 10)),
        ("Veg Puff", True, True, True, "medium", ["gluten", "egg"], (49, 89), (5, 10)),
        ("Paneer Puff", True, True, True, "medium", ["gluten", "dairy", "egg"], (69, 109), (5, 10)),
        ("Egg Puff", False, False, True, "medium", ["gluten", "egg"], (49, 89), (5, 10)),
        ("Chicken Sandwich", False, False, False, "medium", ["gluten", "egg"], (99, 149), (8, 14)),
        ("Paneer Sandwich", True, True, True, "medium", ["gluten", "dairy"], (99, 149), (8, 14)),
        ("Cheese Corn Sandwich", True, True, True, "mild", ["gluten", "dairy"], (99, 149), (8, 14)),
        ("Chocolate Cake Slice", True, True, True, "mild", ["gluten", "dairy", "egg"], (99, 159), (5, 10)),
        ("Red Velvet Cake Slice", True, True, True, "mild", ["gluten", "dairy", "egg"], (119, 179), (5, 10)),
        ("Black Forest Pastry", True, True, True, "mild", ["gluten", "dairy", "egg"], (79, 129), (5, 10)),
        ("Fruit Tart", True, True, True, "mild", ["gluten", "dairy", "egg"], (99, 149), (5, 10)),
        ("Macarons (4 pc)", True, True, True, "mild", ["tree_nut", "egg"], (149, 229), (5, 10)),
        ("Brownie", True, True, True, "mild", ["gluten", "dairy", "egg"], (79, 129), (5, 10)),
        ("Cookies (4 pc)", True, True, True, "mild", ["gluten", "dairy", "egg"], (69, 109), (5, 10)),
        ("Almond Croissant", True, True, True, "mild", ["gluten", "dairy", "egg", "tree_nut"], (119, 179), (5, 10)),
        ("Garlic Bread", True, True, True, "mild", ["gluten", "dairy"], (89, 139), (6, 12)),
        ("Cheese Garlic Bread", True, True, True, "mild", ["gluten", "dairy"], (109, 159), (6, 12)),
        ("Cold Coffee", True, True, True, "mild", ["dairy"], (99, 149), (5, 10)),
        ("Cafe Latte", True, True, True, "mild", ["dairy"], (99, 149), (5, 10)),
        ("Fresh Orange Juice", True, True, True, "mild", [], (79, 129), (3, 6)),
    ],
    "Healthy": [
        ("Grilled Chicken Salad", False, False, False, "mild", ["egg"], (199, 289), (12, 20)),
        ("Paneer Quinoa Bowl", True, True, True, "mild", ["dairy"], (219, 319), (15, 25)),
        ("Sprouts Salad", True, True, True, "mild", [], (129, 189), (8, 14)),
        ("Grilled Fish with Veggies", False, False, False, "mild", ["shellfish"], (279, 389), (18, 28)),
        ("Chicken Breast with Brown Rice", False, False, False, "mild", [], (229, 329), (18, 28)),
        ("Veg Buddha Bowl", True, True, True, "mild", ["sesame"], (189, 279), (12, 20)),
        ("Egg White Omelette", False, False, True, "mild", ["egg"], (129, 189), (8, 14)),
        ("Oats Upma", True, True, True, "mild", [], (99, 149), (8, 14)),
        ("Poha", True, True, True, "mild", ["peanut"], (79, 129), (6, 12)),
        ("Moong Dal Chilla (2 pc)", True, True, True, "mild", [], (99, 149), (10, 16)),
        ("Grilled Paneer Tikka", True, True, True, "medium", ["dairy"], (199, 289), (15, 25)),
        ("Chicken Soup Clear", False, False, False, "mild", [], (119, 179), (10, 16)),
        ("Tomato Soup", True, True, True, "mild", ["dairy"], (99, 149), (8, 14)),
        ("Multigrain Sandwich Veg", True, True, True, "mild", ["gluten"], (119, 179), (8, 14)),
        ("Multigrain Sandwich Chicken", False, False, False, "mild", ["gluten", "egg"], (149, 219), (8, 14)),
        ("Fruit Bowl", True, True, True, "mild", [], (99, 149), (5, 10)),
        ("Smoothie Berry Blast", True, True, True, "mild", ["dairy"], (119, 179), (5, 10)),
        ("Smoothie Mango Tango", True, True, True, "mild", ["dairy"], (119, 179), (5, 10)),
        ("Protein Shake", True, True, True, "mild", ["dairy"], (149, 219), (5, 10)),
        ("Grilled Chicken Wrap", False, False, False, "medium", ["gluten"], (169, 249), (12, 20)),
        ("Paneer Wrap", True, True, True, "medium", ["gluten", "dairy"], (149, 219), (12, 20)),
        ("Soya Chaap Salad", True, True, True, "medium", ["soy"], (169, 249), (12, 20)),
        ("Chicken Tikka Salad", False, False, False, "medium", ["dairy"], (219, 319), (15, 25)),
        ("Buttermilk", True, True, True, "mild", ["dairy"], (59, 99), (3, 6)),
        ("Coconut Water", True, True, True, "mild", [], (59, 99), (2, 5)),
    ],
    "Mughlai": [
        ("Chicken Mughlai Handi", False, False, False, "medium", ["dairy", "tree_nut"], (299, 429), (25, 40)),
        ("Mutton Mughlai", False, False, False, "medium", ["dairy", "tree_nut"], (399, 549), (35, 50)),
        ("Paneer Mughlai", True, True, True, "medium", ["dairy", "tree_nut"], (249, 359), (20, 32)),
        ("Chicken Malai Tikka", False, False, False, "mild", ["dairy"], (279, 399), (20, 32)),
        ("Mutton Seekh Kebab (4 pc)", False, False, False, "spicy", [], (299, 429), (20, 32)),
        ("Chicken Seekh Kebab (4 pc)", False, False, False, "medium", [], (249, 359), (18, 28)),
        ("Paneer Seekh Kebab (4 pc)", True, True, True, "medium", ["dairy"], (229, 329), (18, 28)),
        ("Hara Bhara Kebab (4 pc)", True, True, True, "medium", [], (199, 289), (15, 25)),
        ("Galouti Kebab (4 pc)", False, False, False, "medium", ["gluten"], (329, 459), (22, 35)),
        ("Shami Kebab (4 pc)", False, False, False, "medium", ["egg"], (279, 399), (20, 32)),
        ("Chicken Reshmi Kebab (4 pc)", False, False, False, "mild", ["dairy"], (279, 399), (20, 32)),
        ("Butter Naan", True, True, True, "mild", ["gluten", "dairy"], (60, 90), (5, 10)),
        ("Roomali Roti (2 pc)", True, True, True, "mild", ["gluten"], (70, 110), (5, 10)),
        ("Kulcha (2 pc)", True, True, True, "mild", ["gluten", "dairy"], (80, 120), (5, 10)),
        ("Chicken Curry Mughlai", False, False, False, "medium", ["dairy"], (269, 379), (22, 35)),
        ("Egg Curry Mughlai", False, False, True, "medium", ["egg", "dairy"], (199, 289), (18, 28)),
        ("Dal Mughlai", True, True, True, "mild", ["dairy"], (179, 259), (15, 25)),
        ("Subz Mughlai", True, True, True, "medium", ["dairy", "tree_nut"], (199, 289), (18, 28)),
        ("Chicken Pulao", False, False, False, "medium", ["dairy"], (219, 319), (22, 35)),
        ("Veg Pulao", True, True, True, "mild", ["dairy"], (169, 249), (18, 28)),
        ("Shahi Tukray", True, True, True, "mild", ["gluten", "dairy", "tree_nut"], (99, 149), (5, 10)),
        ("Kesar Kulfi", True, True, True, "mild", ["dairy", "tree_nut"], (99, 149), (5, 10)),
        ("Chicken Changezi", False, False, False, "spicy", ["dairy"], (289, 409), (25, 40)),
        ("Paneer Lababdar", True, True, True, "medium", ["dairy"], (229, 329), (18, 28)),
        ("Masala Chai", True, True, True, "mild", ["dairy"], (40, 70), (3, 6)),
    ],
}

RESTAURANT_NAME_BITS = {
    "North Indian": (["Tandoori", "Punjabi", "Dhaba", "Royal", "Spice", "Kadai", "Anardana", "Mirchi"], ["Kitchen", "Rasoi", "House", "Tadka", "Darbar", "Bhojnalaya", "Curry Co.", "Zaika"]),
    "South Indian": (["Banana Leaf", "Sangeetha", "Saravana", "Annapoorna", "Dosa", "Idli", "Meenakshi", "Kongu"], ["Bhavan", "Mess", "Kitchen", "Cafe", "Bhojnalaya", "Express", "Meals", "Nivas"]),
    "Chinese": (["Dragon", "Wok", "Panda", "Golden", "Lotus", "Jade", "Bamboo", "Red Lantern"], ["House", "Kitchen", "Wok", "Garden", "Express", "Bistro", "Co.", "Corner"]),
    "Biryani": (["Dum", "Nawabi", "Hyderabadi", "Ambur", "Seeraga", "Malabar", "Kacchi", "Pakki"], ["Biryani", "House", "Kitchen", "Co.", "Express", "Darbar", "Bhojnalaya", "Corner"]),
    "Pizza": (["Oven", "Slice", "Crust", "Basil", "Firewood", "Cheese", "Napoli", "Rustic"], ["Pizza", "Pizzeria", "Oven", "Co.", "House", "Kitchen", "Bistro", "Corner"]),
    "Burger": (["Stack", "Smash", "Bun", "Grill", "Burger", "Patty", "Flame", "Toasted"], ["Burger Co.", "Kitchen", "House", "Bistro", "Joint", "Express", "Co.", "Corner"]),
    "Thai": (["Bangkok", "Siam", "Lemongrass", "Orchid", "Lotus", "Tuk Tuk", "Sala", "Khao"], ["Thai Kitchen", "Bistro", "House", "Co.", "Cafe", "Express", "Corner", "Garden"]),
    "Continental": (["Cafe", "Bistro", "Olive", "Fork", "Table", "Terrace", "Courtyard", "Studio"], ["Continental", "Cafe", "Bistro", "Kitchen", "House", "Co.", "Corner", "Garden"]),
    "Chaat": (["Bombay", "Gali", "Masala", "Chatpata", "Jhal", "Khatta", "Mumbai", "Street"], ["Chaat", "Corner", "House", "Bhandar", "Co.", "Kitchen", "Express", "Adda"]),
    "Bakery": (["Crumb", "Oven", "Flour", "Sugar", "Golden", "Vanilla", "Cocoa", "Butter"], ["Bakery", "Cafe", "House", "Co.", "Kitchen", "Corner", "Bistro", "Studio"]),
    "Healthy": (["Green", "Fresh", "Nourish", "Vital", "Pure", "Earth", "Sprout", "Wellness"], ["Bowls", "Kitchen", "Cafe", "Co.", "Salads", "Bistro", "Corner", "House"]),
    "Mughlai": (["Nawabi", "Shahi", "Badshah", "Sultan", "Mughal", "Darbar", "Kebab", "Anarkali"], ["Kitchen", "House", "Darbar", "Co.", "Bhojnalaya", "Corner", "Express", "Rasoi"]),
}

DESCRIPTIONS = [
    "Family-run kitchen known for consistent taste and generous portions.",
    "Popular neighbourhood favourite with quick service and fresh ingredients.",
    "Chef-led kitchen focusing on authentic regional flavours.",
    "Rated highly for hygiene, packaging and on-time delivery.",
    "Casual dining spot loved for value-for-money combos.",
    "Slow-cooked specials prepared fresh through the day.",
    "Modern kitchen blending classic recipes with a light twist.",
    "Trusted local brand with a loyal repeat customer base.",
]

INTENTS = [
    {"id": 1, "text": "Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian.", "expect": {"diet": "veg", "max_budget": 300, "max_eta_min": 30, "allergens_exclude": ["peanut"], "spice": "spicy"}},
    {"id": 2, "text": "I want a Jain pizza under ₹400.", "expect": {"diet": "jain", "max_budget": 400, "cuisine": "Pizza"}},
    {"id": 3, "text": "Find me a chicken biryani under ₹350 with rating above 4.0.", "expect": {"diet": "nonveg", "max_budget": 350, "min_rating": 4.0, "cuisine": "Biryani"}},
    {"id": 4, "text": "Vegetarian dosa under ₹150, no gluten issues, I'm allergic to peanut.", "expect": {"diet": "veg", "max_budget": 150, "allergens_exclude": ["peanut"]}},
    {"id": 5, "text": "Something mild for a kid, eggetarian, under ₹200.", "expect": {"diet": "eggetarian", "max_budget": 200, "spice": "mild"}},
    {"id": 6, "text": "Extra spicy chicken wings, budget ₹500.", "expect": {"diet": "nonveg", "max_budget": 500, "spice": "extra_spicy"}},
    {"id": 7, "text": "Jain chaat under ₹200, no onion garlic.", "expect": {"diet": "jain", "max_budget": 200, "cuisine": "Chaat"}},
    {"id": 8, "text": "Healthy salad under ₹250, vegetarian.", "expect": {"diet": "veg", "max_budget": 250, "cuisine": "Healthy"}},
    {"id": 9, "text": "Paneer dish under ₹300, medium spice, no dairy allergy... wait I am allergic to dairy.", "expect": {"diet": "veg", "max_budget": 300, "allergens_exclude": ["dairy"], "spice": "medium"}},
    {"id": 10, "text": "Two masala dosas please.", "expect": {"diet": "veg", "quantity": 2}},
    {"id": 11, "text": "Show my cart.", "expect": {"action": "view_cart"}},
    {"id": 12, "text": "Track my order.", "expect": {"action": "track_order"}},
    {"id": 13, "text": "Cancel my order.", "expect": {"action": "cancel_order"}},
    {"id": 14, "text": "Find something cheaper than ₹150, vegetarian.", "expect": {"diet": "veg", "max_budget": 150}},
    {"id": 15, "text": "Add one more dosa.", "expect": {"action": "add_more"}},
    {"id": 16, "text": "Remove that from the cart.", "expect": {"action": "remove_item"}},
    {"id": 17, "text": "Swap the paneer for something less spicy.", "expect": {"action": "swap_item"}},
    {"id": 18, "text": "Non-veg Thai curry under ₹400, spicy.", "expect": {"diet": "nonveg", "max_budget": 400, "cuisine": "Thai", "spice": "spicy"}},
    {"id": 19, "text": "Eggless cake slice under ₹200.", "expect": {"diet": "veg", "max_budget": 200, "allergens_exclude": ["egg"]}},
    {"id": 20, "text": "Burger under ₹200 for a vegetarian, no egg.", "expect": {"diet": "veg", "max_budget": 200, "cuisine": "Burger", "allergens_exclude": ["egg"]}},
    {"id": 21, "text": "Mughlai kebab under ₹450, non-veg.", "expect": {"diet": "nonveg", "max_budget": 450, "cuisine": "Mughlai"}},
    {"id": 22, "text": "South Indian breakfast under ₹120, Jain.", "expect": {"diet": "jain", "max_budget": 120, "cuisine": "South Indian"}},
    {"id": 23, "text": "Chinese noodles under ₹250, spicy, vegetarian.", "expect": {"diet": "veg", "max_budget": 250, "cuisine": "Chinese", "spice": "spicy"}},
    {"id": 24, "text": "Dessert under ₹150, no tree nuts.", "expect": {"max_budget": 150, "allergens_exclude": ["tree_nut"]}},
    {"id": 25, "text": "Continental pasta under ₹300, mild, eggetarian.", "expect": {"diet": "eggetarian", "max_budget": 300, "cuisine": "Continental", "spice": "mild"}},
    {"id": 26, "text": "Order a family biryani for 4 people under ₹900.", "expect": {"max_budget": 900, "cuisine": "Biryani"}},
    {"id": 27, "text": "Bakery items under ₹150, no egg, no dairy.", "expect": {"max_budget": 150, "cuisine": "Bakery", "allergens_exclude": ["egg", "dairy"]}},
    {"id": 28, "text": "North Indian thali style meal under ₹350, vegetarian.", "expect": {"diet": "veg", "max_budget": 350, "cuisine": "North Indian"}},
    {"id": 29, "text": "Something fast, arrives in 20 minutes, vegetarian.", "expect": {"diet": "veg", "max_eta_min": 20}},
    {"id": 30, "text": "Pizza for a Jain customer under ₹500.", "expect": {"diet": "jain", "max_budget": 500, "cuisine": "Pizza"}},
    {"id": 31, "text": "Chicken pizza under ₹500, extra spicy.", "expect": {"diet": "nonveg", "max_budget": 500, "cuisine": "Pizza", "spice": "extra_spicy"}},
    {"id": 32, "text": "Veg burger combo under ₹300, no gluten allergy... actually gluten allergy.", "expect": {"diet": "veg", "max_budget": 300, "allergens_exclude": ["gluten"]}},
    {"id": 33, "text": "Healthy bowl under ₹300, eggetarian.", "expect": {"diet": "eggetarian", "max_budget": 300, "cuisine": "Healthy"}},
    {"id": 34, "text": "Chaat under ₹100, spicy, Jain.", "expect": {"diet": "jain", "max_budget": 100, "cuisine": "Chaat", "spice": "spicy"}},
    {"id": 35, "text": "Mutton dish under ₹500, non-veg.", "expect": {"diet": "nonveg", "max_budget": 500}},
    {"id": 36, "text": "Veg momos under ₹200.", "expect": {"diet": "veg", "max_budget": 200}},
    {"id": 37, "text": "Coffee and pastry under ₹250.", "expect": {"max_budget": 250, "cuisine": "Bakery"}},
    {"id": 38, "text": "Jain thali under ₹400.", "expect": {"diet": "jain", "max_budget": 400}},
    {"id": 39, "text": "Extra spicy chicken 65 under ₹300.", "expect": {"diet": "nonveg", "max_budget": 300, "spice": "extra_spicy"}},
    {"id": 40, "text": "Light dinner under ₹250, vegetarian, mild spice.", "expect": {"diet": "veg", "max_budget": 250, "spice": "mild"}},
]


def gen_restaurants() -> list[dict]:
    restaurants = []
    per_cuisine = 10  # 12 cuisines x 10 = 120
    rid = 0
    for cuisine in CUISINES:
        pre, suf = RESTAURANT_NAME_BITS[cuisine]
        for i in range(per_cuisine):
            rid += 1
            city = rng.choice(CITIES)
            area = rng.choice(AREAS[city])
            name = f"{rng.choice(pre)} {rng.choice(suf)}"
            # Ensure unique-ish names by appending area on collision
            if any(r["name"] == name for r in restaurants):
                name = f"{name} {area}"
            rating = round(rng.uniform(3.6, 4.9), 1)
            restaurants.append({
                "id": rid,
                "name": name,
                "cuisine": cuisine,
                "city": city,
                "area": area,
                "rating": rating,
                "review_count": rng.randint(120, 4800),
                "distance_km": round(rng.uniform(0.8, 8.5), 1),
                "delivery_fee": rng.choice([0, 0, 20, 30, 40, 50]),
                "min_order": rng.choice([99, 149, 199, 249]),
                "is_open": rng.random() > 0.12,  # ~12% closed for testing
                "open_from": "08:00",
                "open_to": "23:00",
                "description": rng.choice(DESCRIPTIONS),
                "tags": rng.sample(["Bestseller", "Fast Delivery", "Pure Veg", "Family Friendly", "New", "Offers", "Hygienic"], k=rng.randint(1, 3)),
                "image_url": "",
            })
    return restaurants


def gen_dishes(restaurants: list[dict]) -> list[dict]:
    dishes = []
    did = 0
    for r in restaurants:
        bank = list(DISH_BANK[r["cuisine"]])
        rng.shuffle(bank)
        for (name, is_veg, is_jain, is_egg, spice, allergens, (plo, phi), (tlo, thi)) in bank:
            did += 1
            price = rng.randint(plo, phi)
            # round to nearest 9/5 for realism
            price = int(round(price / 10.0)) * 10 - 1 if price % 10 else price
            dishes.append({
                "id": did,
                "restaurant_id": r["id"],
                "name": name,
                "description": f"{name} — freshly prepared at {r['name']}.",
                "price": max(price, 29),
                "is_veg": is_veg,
                "is_jain": is_jain,
                "is_eggetarian": is_egg,
                "spice_level": spice,
                "allergens": allergens,
                "prep_time_min": rng.randint(tlo, thi),
                "rating": round(min(5.0, max(3.5, r["rating"] + rng.uniform(-0.4, 0.4))), 1),
                "is_bestseller": rng.random() < 0.15,
                "calories": rng.randint(120, 850),
                "image_url": "",
            })
    return dishes


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    restaurants = gen_restaurants()
    dishes = gen_dishes(restaurants)
    assert len(restaurants) == 120, len(restaurants)
    assert len(dishes) == 3000, len(dishes)

    (OUT / "restaurants.json").write_text(json.dumps(restaurants, indent=2))
    (OUT / "dishes.json").write_text(json.dumps(dishes, indent=2))
    (OUT / "intents.json").write_text(json.dumps(INTENTS, indent=2))

    with (OUT / "restaurants.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(restaurants[0].keys()))
        w.writeheader()
        for r in restaurants:
            w.writerow({**r, "tags": ";".join(r["tags"])})
    with (OUT / "dishes.csv").open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(dishes[0].keys()))
        w.writeheader()
        for d in dishes:
            w.writerow({**d, "allergens": ";".join(d["allergens"])})

    (OUT / "README.md").write_text(
        "# Twiggy Genie Dataset\n\n"
        "Generated by `backend/scripts/generate_dataset.py` (seed 20261221, reproducible).\n\n"
        "| File | Rows | Description |\n|---|---|---|\n"
        "| restaurants.json / .csv | 120 | Restaurants across 6 cities, 12 cuisines |\n"
        "| dishes.json / .csv | 3,000 | 25 dishes per restaurant |\n"
        "| intents.json | 40 | Sample natural-language intents with expected outcomes |\n\n"
        "## Schema\n\n"
        "**Restaurant**: id, name, cuisine, city, area, rating, review_count, distance_km, "
        "delivery_fee, min_order, is_open, open_from, open_to, description, tags, image_url\n\n"
        "**Dish**: id, restaurant_id, name, description, price (₹), is_veg, is_jain, "
        "is_eggetarian, spice_level (mild/medium/spicy/extra_spicy), allergens "
        "(peanut/tree_nut/dairy/gluten/soy/egg/sesame/shellfish), prep_time_min, rating, "
        "is_bestseller, calories, image_url\n\n"
        "**Intent**: id, text, expect{diet, max_budget, max_eta_min, min_rating, cuisine, "
        "spice, allergens_exclude, quantity, action}\n\n"
        "## Swapping in the official ZIP\n\n"
        "Replace these files with the official dataset (same field names) and re-run "
        "`python scripts/import_dataset.py`. No code changes needed.\n"
    )
    print(f"OK: {len(restaurants)} restaurants, {len(dishes)} dishes, {len(INTENTS)} intents -> {OUT}")


if __name__ == "__main__":
    main()
