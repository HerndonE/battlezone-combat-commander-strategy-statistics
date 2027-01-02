# A list of months
months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December"
]

# Define the paths to the JSON files and their corresponding years
vsr_files = [
    ('data/vsr/Battlezone Combat Commander - VSR Games - 2024.json', 2024),
    ('data/vsr/Battlezone Combat Commander - VSR Games - 2025.json', 2025),
    ('data/vsr/Battlezone Combat Commander - VSR Games - 2026.json', 2026),
	('data/vsr/Battlezone Combat Commander - VSR Games - 2027.json', 2027)
]

stock_files = [
    ('data/stock/Battlezone Combat Commander - Stock Games - 2026.json', 2026)
]

game_types = {
    "vsr": vsr_files,
    "stock": stock_files,
}

map_list = 'data/maplist.json'

# Output path for the combined JSON
output_path = 'data/data.json'
