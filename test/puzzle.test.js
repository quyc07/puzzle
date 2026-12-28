import assert from "node:assert/strict";
import test from "node:test";

import {
  MAJOR_COUNTRY_IDS,
  PIECE_COUNTS,
  buildPuzzle,
  getAllCountries,
  pieceContainsPoint,
  pieceViewBox,
  validatePuzzle,
} from "../src/puzzle.js";

function signature(puzzle) {
  return puzzle.pieces
    .map((piece) => piece.countryIds.join(","))
    .sort()
    .join("|");
}

test("world data includes connected continents and all major countries", () => {
  const countries = getAllCountries();
  const ids = new Set(countries.map((country) => country.id));

  assert.ok(countries.length > 150);
  for (const countryId of MAJOR_COUNTRY_IDS) {
    assert.equal(ids.has(countryId), true, `${countryId} must exist in world data`);
  }
  for (const country of countries) {
    assert.ok(country.paths.length > 0, `${country.id} must have path geometry`);
    assert.ok(country.area > 0, `${country.id} must have positive area`);
    assert.ok(country.neighbors.length > 0, `${country.id} must have at least one neighbor`);
  }
});

test("all supported piece counts produce complete valid puzzles", () => {
  for (const pieceCount of PIECE_COUNTS) {
    for (const seed of [0, 1, 42, 12345, 0xffffffff]) {
      const puzzle = buildPuzzle({ pieceCount, seed });
      const validation = validatePuzzle(puzzle);

      assert.equal(validation.valid, true, `${pieceCount}/${seed}: ${validation.errors.join("; ")}`);
      assert.equal(puzzle.pieces.length, pieceCount);
      assert.equal(validation.pieceCount, pieceCount);
      assert.equal(validation.countryCount, getAllCountries().length);
      assert.equal(puzzle.viewBox.width, 1000);
      assert.equal(puzzle.viewBox.height, 500);
      assert.equal(new Set(puzzle.pieces.map((piece) => piece.color)).size, pieceCount);
    }
  }
});

test("major countries stay whole instead of being cut into fragments", () => {
  for (const pieceCount of PIECE_COUNTS) {
    const puzzle = buildPuzzle({ pieceCount, seed: 1024 });

    for (const countryId of MAJOR_COUNTRY_IDS) {
      const owners = puzzle.pieces.filter((piece) => piece.countryIds.includes(countryId));
      assert.equal(owners.length, 1, `${countryId} must belong to exactly one piece`);
      assert.equal(owners[0].countryIds.includes(countryId), true);
    }
  }
});

test("the same seed recreates the same cut and different seeds vary it", () => {
  for (const pieceCount of [12, 16]) {
    const first = buildPuzzle({ pieceCount, seed: 7 });
    const repeat = buildPuzzle({ pieceCount, seed: 7 });
    const different = buildPuzzle({ pieceCount, seed: 8 });

    assert.equal(signature(first), signature(repeat));
    assert.notEqual(signature(first), signature(different));
  }
});

test("piece geometry helpers provide padded view boxes and center matching", () => {
  const puzzle = buildPuzzle({ pieceCount: 12, seed: 5 });
  const piece = puzzle.pieces.find((candidate) => candidate.countryCount > 1);
  const view = pieceViewBox(piece);
  const [minX, minY, maxX, maxY] = piece.bbox;

  assert.ok(view.x < minX);
  assert.ok(view.y < minY);
  assert.ok(view.x + view.width > maxX);
  assert.ok(view.y + view.height > maxY);
  assert.equal(pieceContainsPoint(piece, piece.center[0], piece.center[1]), true);
  assert.equal(pieceContainsPoint(piece, piece.center[0] + 900, piece.center[1] + 900), false);
});

test("invalid piece count or seed is rejected", () => {
  assert.throws(() => buildPuzzle({ pieceCount: 3, seed: 1 }), /pieceCount/);
  assert.throws(() => buildPuzzle({ pieceCount: 8, seed: 1.5 }), /seed/);
});
