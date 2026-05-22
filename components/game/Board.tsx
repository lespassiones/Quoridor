"use client"
import { useRef, useCallback, useMemo, memo } from "react"
import { motion } from "framer-motion"
import { GameState, Position, Wall } from "@/types"
import { getValidMoves, isValidWall } from "@/lib/game-engine"
import { useGameStore } from "@/store/game-store"

// ─── Layout constants ────────────────────────────────────────────────────────
const CELL = 52
const GAP  = 8
const WT   = 10   // wall thickness
const BS   = 9    // board size
const UNIT = CELL + GAP          // 60
const BOARD_PX = BS * CELL + (BS - 1) * GAP  // 532
const R    = 8    // cell corner radius

const cx = (col: number) => col * UNIT
const cy = (row: number) => row * UNIT

// Wall half-segments — a wall at (r,c) covers TWO unit cells
const wallX = (w: Wall) =>
  w.orientation === "horizontal"
    ? cx(w.col)
    : cx(w.col) + CELL + (GAP - WT) / 2

const wallY = (w: Wall) =>
  w.orientation === "horizontal"
    ? cy(w.row) + CELL + (GAP - WT) / 2
    : cy(w.row)

const wallW = (w: Wall) => w.orientation === "horizontal" ? CELL * 2 + GAP : WT
const wallH = (w: Wall) => w.orientation === "horizontal" ? WT : CELL * 2 + GAP

// ─── Player colors ───────────────────────────────────────────────────────────
// Index 1 = blue (the viewer), index 2 = red (the opponent), 3/4 for 4-player.
const PLAYER_COLORS = ["#667eea", "#f56565", "#48bb78", "#ed8936"]

// ─── Component ───────────────────────────────────────────────────────────────
interface Props {
  gameState: GameState
  myPlayerId: string
  onMove: (pos: Position) => void
  onWall: (wall: Wall) => void
  disabled?: boolean
  /** Rotate the board 180° so this viewer sees their own pawn at the bottom. */
  flip?: boolean
}

function Board({ gameState, myPlayerId, onMove, onWall, disabled, flip = false }: Props) {
  const { selectedAction, wallOrientation } = useGameStore()

  const svgRef   = useRef<SVGSVGElement>(null)
  const hoverRef = useRef<SVGRectElement>(null)
  const lastHoverKey = useRef<string | null>(null)

  const isMyTurn  = gameState.currentTurn === myPlayerId && !disabled
  const myPlayer  = gameState.players.find(p => p.id === myPlayerId)
  const isWallMode = isMyTurn && selectedAction === "wall" && (myPlayer?.wallsLeft ?? 0) > 0
  const isMoveMode = isMyTurn && selectedAction === "move"

  // ── Orientation transform ─────────────────────────────────────────────────
  // `flip` rotates the board 180°. Each helper is its own inverse, so the same
  // function converts logical→display and display→logical.
  const tRow = useCallback((r: number) => (flip ? BS - 1 - r : r), [flip])
  const tCol = useCallback((c: number) => (flip ? BS - 1 - c : c), [flip])
  const tWall = useCallback(
    (w: Wall): Wall => (flip ? { ...w, row: BS - 2 - w.row, col: BS - 2 - w.col } : w),
    [flip]
  )

  // ── Viewer-relative colors (2-player: you = blue, opponent = red) ──────────
  const colorIndex = (pid?: string): number => {
    if (gameState.players.length === 2) return pid === myPlayerId ? 1 : 2
    const idx = gameState.players.findIndex(p => p.id === pid)
    return (idx >= 0 ? idx : 0) + 1
  }
  const colorOf = (pid?: string) => PLAYER_COLORS[(colorIndex(pid) - 1) % 4]

  const validMoves = useMemo(
    () => (isMoveMode ? getValidMoves(gameState, myPlayerId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameState, myPlayerId, isMoveMode]
  )

  const validMovesSet = useMemo(
    () => new Set(validMoves.map(m => `${m.row},${m.col}`)),
    [validMoves]
  )

  // ── Direct-DOM hover (zero React re-renders), in display coords ────────────
  const showHover = useCallback((wall: Wall | null) => {
    const rect = hoverRef.current
    if (!rect) return
    if (!wall) {
      rect.setAttribute("display", "none")
      lastHoverKey.current = null
      return
    }
    const key = `${wall.row},${wall.col},${wall.orientation}`
    if (key === lastHoverKey.current) return   // no-op if same
    lastHoverKey.current = key
    rect.setAttribute("display", "block")
    rect.setAttribute("x",      String(wallX(wall)))
    rect.setAttribute("y",      String(wallY(wall)))
    rect.setAttribute("width",  String(wallW(wall)))
    rect.setAttribute("height", String(wallH(wall)))
  }, [])

  // ── Mouse-move: derive the hovered wall from coords (display space) ────────
  const handleMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (!isWallMode) return
    const { left, top } = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - left
    const my = e.clientY - top

    const col    = Math.floor(mx / UNIT)
    const row    = Math.floor(my / UNIT)
    const localX = mx - col * UNIT
    const localY = my - row * UNIT

    if (wallOrientation === "horizontal") {
      if (localY > CELL && row < BS - 1) {
        const wc = Math.max(0, Math.min(BS - 2, localX < UNIT / 2 ? col - 1 : col))
        showHover({ row, col: wc, orientation: "horizontal" })
        return
      }
    } else {
      if (localX > CELL && col < BS - 1) {
        const wr = Math.max(0, Math.min(BS - 2, localY < UNIT / 2 ? row - 1 : row))
        showHover({ row: wr, col, orientation: "vertical" })
        return
      }
    }
    showHover(null)
  }, [isWallMode, wallOrientation, showHover])

  // ── Click handler ─────────────────────────────────────────────────────────
  const handleClick = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (!isMyTurn) return
    const { left, top } = e.currentTarget.getBoundingClientRect()
    const mx = e.clientX - left
    const my = e.clientY - top
    const col    = Math.floor(mx / UNIT)
    const row    = Math.floor(my / UNIT)
    const localX = mx - col * UNIT
    const localY = my - row * UNIT

    if (isMoveMode) {
      // Click inside cell area — convert the display cell back to logical.
      if (localX < CELL && localY < CELL && row < BS && col < BS) {
        const pos = { row: tRow(row), col: tCol(col) }
        if (validMovesSet.has(`${pos.row},${pos.col}`)) onMove(pos)
      }
      return
    }

    if (isWallMode) {
      let displayWall: Wall | null = null
      if (wallOrientation === "horizontal" && localY > CELL && row < BS - 1) {
        const wc = Math.max(0, Math.min(BS - 2, localX < UNIT / 2 ? col - 1 : col))
        displayWall = { row, col: wc, orientation: "horizontal" }
      } else if (wallOrientation === "vertical" && localX > CELL && col < BS - 1) {
        const wr = Math.max(0, Math.min(BS - 2, localY < UNIT / 2 ? row - 1 : row))
        displayWall = { row: wr, col, orientation: "vertical" }
      }
      if (displayWall) {
        const wall = tWall(displayWall) // back to logical coords
        if (isValidWall(gameState, wall)) {
          showHover(null)
          lastHoverKey.current = null
          onWall(wall)
        }
      }
    }
  }, [isMyTurn, isMoveMode, isWallMode, wallOrientation, validMovesSet, gameState, onMove, onWall, showHover, tRow, tCol, tWall])

  return (
    <div className="board-wrap" style={{ width: BOARD_PX, height: BOARD_PX }}>
      <svg
        ref={svgRef}
        width={BOARD_PX}
        height={BOARD_PX}
        className={`board-svg ${isWallMode ? "board-svg-crosshair" : "board-svg-default"}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => showHover(null)}
        onClick={handleClick}
      >
        <defs>
          <filter id="neu-cell" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="2.5" dy="2.5" stdDeviation="2.5" floodColor="#c5ccd6" floodOpacity="0.9" />
            <feDropShadow dx="-2.5" dy="-2.5" stdDeviation="2.5" floodColor="#ffffff" floodOpacity="1" />
          </filter>
          <filter id="neu-cell-valid" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor="#667eea" floodOpacity="0.4" />
          </filter>
        </defs>

        {/* Cells — the SVG grid is in display space; each cell maps back to a
            logical cell to decide whether it is a valid destination. */}
        {Array.from({ length: BS }, (_, dr) =>
          Array.from({ length: BS }, (_, dc) => {
            const valid = validMovesSet.has(`${tRow(dr)},${tCol(dc)}`)
            return (
              <rect
                key={`c${dr},${dc}`}
                x={cx(dc)} y={cy(dr)}
                width={CELL} height={CELL}
                rx={R} ry={R}
                fill={valid ? "rgba(102,126,234,0.08)" : "#e8ecf1"}
                filter={valid ? "url(#neu-cell-valid)" : "url(#neu-cell)"}
                className="board-cell-svg"
              />
            )
          })
        )}

        {validMoves.map(m => (
          <circle
            key={`vm${m.row},${m.col}`}
            cx={cx(tCol(m.col)) + CELL / 2}
            cy={cy(tRow(m.row)) + CELL / 2}
            r={5}
            fill="rgba(102,126,234,0.5)"
            className="board-cell-svg"
          />
        ))}

        {gameState.walls.map((w, i) => {
          const dw = tWall(w)
          const ci = colorIndex(w.playerId)
          return (
            <rect
              key={`w${i}`}
              x={wallX(dw)} y={wallY(dw)}
              width={wallW(dw)} height={wallH(dw)}
              rx={4} ry={4}
              fill={PLAYER_COLORS[(ci - 1) % 4]}
              opacity={0.9}
              className={`board-wall-placed wall-p${ci}`}
            />
          )
        })}

        <rect
          ref={hoverRef}
          display="none"
          rx={4} ry={4}
          fill={colorOf(myPlayerId)}
          opacity={0.35}
          className="board-hover-rect"
        />
      </svg>

      {gameState.players.map((player, idx) => {
        const ci    = colorIndex(player.id)
        const color = PLAYER_COLORS[(ci - 1) % 4]
        const isMe  = player.id === myPlayerId
        const tx    = cx(tCol(player.position.col)) + CELL / 2
        const ty    = cy(tRow(player.position.row)) + CELL / 2
        const shadowClass = isMe ? `pawn-me-${ci}` : `pawn-other-${ci}`

        return (
          <motion.div
            key={player.id}
            animate={{ x: tx, y: ty }}
            transition={{ type: "spring", stiffness: 400, damping: 32, mass: 0.6 }}
            className="board-pawn-wrap"
            style={{ x: tx, y: ty, translateX: "-50%", translateY: "-50%" }}
          >
            <div
              className={`board-pawn ${shadowClass}`}
              style={{ background: color }}
            >
              {idx + 1}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}

export default memo(Board)
