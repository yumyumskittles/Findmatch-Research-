# CORe50 subset for FindMatch (50 items)

50 everyday objects from the CORe50 dataset, in 10 groups of 5 look-alikes:
plug adapters, phones, scissors, light bulbs, drink cans, glasses, balls,
markers, cups and remote controls.

- `found/` + `found_items.csv`: one photo per object from session 1 (indoor, wood
  background). Register these as the found items.
- `queries/` + `queries.csv`: one different photo per object from session 7
  (white wall, wood floor, strong sunlight). Use these as the lost-item searches.
- `item_key` links each query to its found item.
- Descriptions were written by the FindMatch team from the photos; the photos are
  350x350 frames from CORe50.

## How to load it
Quickest: log in as admin, open Register Item and click **Load included dataset**.
It imports all 50 found items and 50 test queries.

By hand:
1. Log in as admin.
2. Register Item, then "Import Found Items from CSV": choose `found_items.csv` and
   select all photos in `found/`. Click Import.
3. Evaluation, then "Import Test Queries from CSV": choose `queries.csv` and select
   all photos in `queries/`. Click Import.
4. Click "Run evaluation".

## License and citation
CORe50 is released under the Creative Commons Attribution 4.0 International
License (CC BY 4.0). Source: https://vlomonaco.github.io/core50

Lomonaco, V., & Maltoni, D. (2017). CORe50: a New Dataset and Benchmark for
Continuous Object Recognition. Proceedings of the 1st Annual Conference on Robot
Learning, PMLR 78:17-26.
