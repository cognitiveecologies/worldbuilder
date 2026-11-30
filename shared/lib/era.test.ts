import { describe, it, expect } from 'vitest';
import { erasOverlapping, primaryEra, type TimedNode } from './era.ts';
import type { Era } from '../types.ts';

const horse: Era = { id: 'horse', name: 'Horse Tram Days', tStart: 1820, tEnd: 1860, color: null };
const cable: Era = { id: 'cable', name: 'Cable Days', tStart: 1912, tEnd: 1948, color: null };
const electric: Era = { id: 'electric', name: 'Electric Days', tStart: 1948, tEnd: 1975, color: null };
const eras = [horse, cable, electric];

describe('erasOverlapping', () => {
  it('finds the single era a fully-contained node falls inside', () => {
    const node: TimedNode = { eraId: null, tStart: 1920, tEnd: 1925 };
    expect(erasOverlapping(node, eras).map((e) => e.id)).toEqual(['cable']);
  });

  it('finds every era a spanning node touches, earliest first', () => {
    const node: TimedNode = { eraId: null, tStart: 1940, tEnd: 1955 };
    expect(erasOverlapping(node, eras).map((e) => e.id)).toEqual(['cable', 'electric']);
  });

  it('treats a node with no tEnd as a single instant', () => {
    const node: TimedNode = { eraId: null, tStart: 1925, tEnd: null };
    expect(erasOverlapping(node, eras).map((e) => e.id)).toEqual(['cable']);
  });

  it('returns nothing for a node entirely outside every era', () => {
    const node: TimedNode = { eraId: null, tStart: 1700, tEnd: 1710 };
    expect(erasOverlapping(node, eras)).toEqual([]);
  });

  it('returns nothing for a completely undated node with no override', () => {
    const node: TimedNode = { eraId: null, tStart: null, tEnd: null };
    expect(erasOverlapping(node, eras)).toEqual([]);
  });

  it('an explicit eraId override wins outright, even against a contradicting date range', () => {
    const node: TimedNode = { eraId: 'horse', tStart: 1920, tEnd: 1925 };
    expect(erasOverlapping(node, eras).map((e) => e.id)).toEqual(['horse']);
  });

  it('an override pointing at an era not in the given list resolves to nothing, not a crash', () => {
    const node: TimedNode = { eraId: 'nonexistent', tStart: 1920, tEnd: 1925 };
    expect(erasOverlapping(node, eras)).toEqual([]);
  });

  it('does not throw on a malformed range where tEnd is before tStart', () => {
    const node: TimedNode = { eraId: null, tStart: 1925, tEnd: 1900 };
    expect(() => erasOverlapping(node, eras)).not.toThrow();
    // Collapses to the instant at tStart rather than reporting a bogus range.
    expect(erasOverlapping(node, eras).map((e) => e.id)).toEqual(['cable']);
  });
});

describe('primaryEra', () => {
  it('picks the era with the larger overlap for a node spanning two', () => {
    // 1940-1948 (8 years) inside 'cable'; 1948-1950 (2 years) inside 'electric'.
    const node: TimedNode = { eraId: null, tStart: 1940, tEnd: 1950 };
    expect(primaryEra(node, eras)?.id).toBe('cable');
  });

  it('breaks an equal-overlap tie by the earlier-starting era', () => {
    // 1908-1912 (4 years, entirely before 'horse' ends... ) — construct an
    // exact tie deliberately: 4 years in 'horse' tail is impossible since
    // horse ends 1860, so instead tie two synthetic equal-width eras.
    const left: Era = { id: 'left', name: 'Left', tStart: 1900, tEnd: 1910, color: null };
    const right: Era = { id: 'right', name: 'Right', tStart: 1910, tEnd: 1920, color: null };
    const node: TimedNode = { eraId: null, tStart: 1905, tEnd: 1915 };
    // 5 years overlap with each — tie goes to the earlier-starting era.
    expect(primaryEra(node, [left, right])?.id).toBe('left');
  });

  it('returns null for a node with no date and no override', () => {
    const node: TimedNode = { eraId: null, tStart: null, tEnd: null };
    expect(primaryEra(node, eras)).toBeNull();
  });

  it('an explicit eraId override wins outright', () => {
    const node: TimedNode = { eraId: 'horse', tStart: 1920, tEnd: 1925 };
    expect(primaryEra(node, eras)?.id).toBe('horse');
  });
});
