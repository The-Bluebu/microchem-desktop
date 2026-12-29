from __future__ import annotations

import statistics
import threading
import time

from app.chemistry import generate_conformers
from app.schemas import ConformerParameters


CASES = {"甲烷": "C", "水": "O", "乙醇": "CCO", "苯": "c1ccccc1", "L-乳酸": "C[C@@H](O)C(=O)O", "D-葡萄糖": "OC[C@H](O)[C@H](O)[C@H](O)[C@@H](O)C=O"}

print("case\tmilliseconds\tmethod\tconformers")
elapsed_values: list[float] = []
for name, smiles in CASES.items():
    started = time.perf_counter()
    output = generate_conformers(smiles, ConformerParameters(count=3), threading.Event(), lambda *_: None)
    elapsed = (time.perf_counter() - started) * 1000
    elapsed_values.append(elapsed)
    print(f"{name}\t{elapsed:.1f}\t{output.method}\t{len(output.conformers)}")
print(f"median\t{statistics.median(elapsed_values):.1f}\t-\t-")
