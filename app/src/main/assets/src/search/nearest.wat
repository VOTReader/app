;; search/nearest.wat — how near a search is to every passage: the sums semantic.js scales and ranks, eight numbers at a time.
;; semantic.js holds this assembled (NEAREST_WASM): npx -p wabt@1 wat2wasm nearest.wat -o nearest.wasm, in base64.
;; Its memory: the passages from 0 up to $q, a row of $d int8 each; the search at $q, $d int16; from $o on a sum (int32) for
;; each row. $d is a multiple of 8; up to 512 no sum can overflow.
(module
  (import "e" "m" (memory 1))
  (func (export "f") (param $q i32) (param $o i32) (param $d i32)
    (local $v i32) (local $k i32) (local $s v128)
    (loop $row
      (local.set $s (v128.const i32x4 0 0 0 0))
      (local.set $k (i32.const 0))
      (loop $eight
        (local.set $s (i32x4.add (local.get $s)
          (i32x4.dot_i16x8_s (v128.load8x8_s (local.get $v)) (v128.load (i32.add (local.get $q) (i32.shl (local.get $k) (i32.const 1)))))))
        (local.set $v (i32.add (local.get $v) (i32.const 8)))
        (br_if $eight (i32.lt_u (local.tee $k (i32.add (local.get $k) (i32.const 8))) (local.get $d))))
      (i32.store (local.get $o) (i32.add
        (i32.add (i32x4.extract_lane 0 (local.get $s)) (i32x4.extract_lane 1 (local.get $s)))
        (i32.add (i32x4.extract_lane 2 (local.get $s)) (i32x4.extract_lane 3 (local.get $s)))))
      (local.set $o (i32.add (local.get $o) (i32.const 4)))
      (br_if $row (i32.lt_u (local.get $v) (local.get $q))))))
