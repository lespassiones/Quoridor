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
const PLAYER_COLORS = ["#667eea", "#f56565", "#48bb78", "#ed8936"]

function playerColor(state: GameState, pid: string) {
  const idx = state.players.findIndex(p => p.id === pid)
  return PLAYER_COLORS[idx >= 0 ? idx % PLAYER_COLORS.length : 0]
}

// ─── Component ───────────────────────────────────────────────────────────────
interface Props {
  gameState: GameState
  myPlayerId: string
  onMove: (pos: Position) => void
  onWall: (wall: Wall) => void
  disabled?: boolean
}

function Board({ gameState, myPlayerId, onMove, onWall, disabled }: Props) {
  const { selectedAction, wallOrientation } = useGameStore()

  const svgRef   = useRef<SVGSVGElement>(null)
  const hoverRef = useRef<SVGRectElement>(null)
  const lastHoverKey = useRef<string | null>(null)

  const isMyTurn  = gameState.currentTurn === myPlayerId && !disabled
  const myPlayer  = gameState.players.find(p => p.id === myPlayerId)
  const isWallMode = isMyTurn && selectedAction === "wall" && (myPlayer?.wallsLeft ?? 0) > 0
  const isMoveMode = isMyTurn && selectedAction === "move"

  const validMoves = useMemo(
    () => (isMoveMode ? getValidMoves(gameState, myPlayerId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameState, myPlayerId, isMoveMode]
  )

  const validMovesSet = useMemo(
    () => new Set(validMoves.map(m => `${m.row},${m.col}`)),
    [validMoves]
  )

  // ── Direct-DOM hover (zero React re-renders) ──────────────────────────────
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

  // ── Mouse-move: one handler for whole SVG, derive wall from coords ────────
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
      // Click inside cell area
      if (localX < CELL && localY < CELL && row < BS && col < BS) {
        if (validMovesSet.has(`${row},${col}`)) onMove({ row, col })
      }
      return
    }

    if (isWallMode) {
      let wall: Wall | null = null
      if (wallOrientation === "horizontal" && localY > CELL && row < BS - 1) {
        const wc = Math.max(0, Math.min(BS - 2, localX < UNIT / 2 ? col - 1 : col))
        wall = { row, col: wc, orientation: "horizontal" }
      } else if (wallOrientation === "vertical" && localX > CELL && col < BS - 1) {
        const wr = Math.max(0, Math.min(BS - 2, localY < UNIT / 2 ? row - 1 : row))
        wall = { row: wr, col, orientation: "vertical" }
      }
      if (wall && isValidWall(gameState, wall)) {
        showHover(null)
        lastHoverKey.current = null
        onWall(wall)
      }
    }
  }, [isMyTurn, isMoveMode, isWallMode, wallOrientation, validMovesSet, gameState, onMove, onWall, showHover])

  const myColor = playerColor(gameState, myPlayerId)

  const playerIndexOf = (pid: string) => gameState.players.findIndex(p => p.id === pid)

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

        {Array.from({ length: BS }, (_, row) =>
          Array.from({ length: BS }, (_, col) => {
            const valid = validMovesSet.has(`${row},${col}`)
            return (
              <rect
                key={`c${row},${col}`}
                x={cx(col)} y={cy(row)}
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
            cx={cx(m.col) + CELL / 2}
            cy={cy(m.row) + CELL / 2}
            r={5}
            fill="rgba(102,126,234,0.5)"
            className="board-cell-svg"
          />
        ))}

        {gameState.walls.map((w, i) => {
          const pidx  = w.playerId ? playerIndexOf(w.playerId) + 1 : 1
          const color = PLAYER_COLORS[(pidx - 1) % PLAYER_COLORS.length]
          return (
            <rect
              key={`w${i}`}
              x={wallX(w)} y={wallY(w)}
              width={wallW(w)} height={wallH(w)}
              rx={4} ry={4}
              fill={color}
              opacity={0.9}
              className={`board-wall-placed wall-p${Math.min(pidx, 4)}`}
            />
          )
        })}

        <rect
          ref={hoverRef}
          display="none"
          rx={4} ry={4}
          fill={myColor}
          opacity={0.35}
          className="board-hover-rect"
        />
      </svg>

      {gameState.players.map((player, idx) => {
        const pidx  = idx + 1
        const color = PLAYER_COLORS[idx % PLAYER_COLORS.length]
        const isMe  = player.id === myPlayerId
        const tx    = cx(player.position.col) + CELL / 2
        const ty    = cy(player.position.row) + CELL / 2
        const shadowClass = isMe ? `pawn-me-${Math.min(pidx, 4)}` : `pawn-other-${Math.min(pidx, 4)}`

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
              {pidx}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}

export default memo(Board)
