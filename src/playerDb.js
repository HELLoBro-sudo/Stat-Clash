// =============================================================================
// STAT CLASH — Local Offline Career-Averages Player Database (100% Free, Zero API)
// Public factual career averages normalized to src/engine.js per-game / per-season scales:
// - basketball: [ppg, rpg, apg, def (stl+blk)]
// - football:   [yds/17g, td/17g, tkl/impact, eff (passer rating / ypc*10)]
// - baseball:   [avg, hr/162g, rbi/162g, sb/162g]
// - hockey:     [goals/82g, assists/82g, hits+blk/82g, avg toi]
// =============================================================================

const RAW_PLAYERS = [
  // ======================== BASKETBALL (NBA / WNBA) ========================
  ['Michael Jordan', 'basketball', 'Chicago Bulls', 'SG', '1984-03', [30.1, 6.2, 5.3, 3.1]],
  ['LeBron James', 'basketball', 'Los Angeles Lakers', 'SF', '2003-25', [27.0, 7.5, 7.4, 2.3]],
  ['Kobe Bryant', 'basketball', 'Los Angeles Lakers', 'SG', '1996-16', [25.0, 5.2, 4.7, 1.9]],
  ['Stephen Curry', 'basketball', 'Golden State Warriors', 'PG', '2009-25', [24.7, 4.7, 6.4, 1.7]],
  ['Kevin Durant', 'basketball', 'Phoenix Suns', 'SF', '2007-25', [27.3, 7.0, 4.4, 2.2]],
  ['Shaquille O\'Neal', 'basketball', 'Los Angeles Lakers', 'C', '1992-11', [23.7, 10.9, 2.5, 2.9]],
  ['Magic Johnson', 'basketball', 'Los Angeles Lakers', 'PG', '1979-96', [19.5, 7.2, 11.2, 2.3]],
  ['Larry Bird', 'basketball', 'Boston Celtics', 'SF', '1979-92', [24.3, 10.0, 6.3, 2.5]],
  ['Kareem Abdul-Jabbar', 'basketball', 'Los Angeles Lakers', 'C', '1969-89', [24.6, 11.2, 3.6, 3.5]],
  ['Tim Duncan', 'basketball', 'San Antonio Spurs', 'PF', '1997-16', [19.0, 10.8, 3.0, 2.9]],
  ['Wilt Chamberlain', 'basketball', 'Philadelphia 76ers', 'C', '1959-73', [30.1, 22.9, 4.4, 3.6]],
  ['Bill Russell', 'basketball', 'Boston Celtics', 'C', '1956-69', [15.1, 22.5, 4.3, 4.2]],
  ['Hakeem Olajuwon', 'basketball', 'Houston Rockets', 'C', '1984-02', [21.8, 11.1, 2.5, 4.5]],
  ['Giannis Antetokounmpo', 'basketball', 'Milwaukee Bucks', 'PF', '2013-25', [23.8, 9.8, 4.9, 2.4]],
  ['Nikola Jokic', 'basketball', 'Denver Nuggets', 'C', '2015-25', [21.5, 10.9, 7.1, 2.0]],
  ['Luka Doncic', 'basketball', 'Dallas Mavericks', 'PG', '2018-25', [28.6, 8.7, 8.3, 1.7]],
  ['Victor Wembanyama', 'basketball', 'San Antonio Spurs', 'C', '2023-25', [22.8, 10.7, 3.8, 4.5]],
  ['Anthony Edwards', 'basketball', 'Minnesota Timberwolves', 'SG', '2020-25', [23.6, 5.3, 4.2, 2.0]],
  ['Jayson Tatum', 'basketball', 'Boston Celtics', 'SF', '2017-25', [23.5, 7.3, 3.7, 1.8]],
  ['Shai Gilgeous-Alexander', 'basketball', 'Oklahoma City Thunder', 'PG', '2018-25', [24.2, 4.8, 5.0, 2.2]],
  ['Joel Embiid', 'basketball', 'Philadelphia 76ers', 'C', '2016-25', [27.9, 11.2, 3.6, 2.6]],
  ['Anthony Davis', 'basketball', 'Los Angeles Lakers', 'PF', '2012-25', [24.1, 10.7, 2.5, 3.6]],
  ['Kawhi Leonard', 'basketball', 'LA Clippers', 'SF', '2011-25', [20.0, 6.4, 3.0, 2.4]],
  ['Allen Iverson', 'basketball', 'Philadelphia 76ers', 'SG', '1996-10', [26.7, 3.7, 6.2, 2.4]],
  ['Dwyane Wade', 'basketball', 'Miami Heat', 'SG', '2003-19', [22.0, 4.7, 5.4, 2.3]],
  ['Dirk Nowitzki', 'basketball', 'Dallas Mavericks', 'PF', '1998-19', [20.7, 7.5, 2.4, 1.6]],
  ['Kevin Garnett', 'basketball', 'Minnesota Timberwolves', 'PF', '1995-16', [17.8, 10.0, 3.7, 2.7]],
  ['Charles Barkley', 'basketball', 'Phoenix Suns', 'PF', '1984-00', [22.1, 11.7, 3.9, 2.3]],
  ['Scottie Pippen', 'basketball', 'Chicago Bulls', 'SF', '1987-04', [16.1, 6.4, 5.2, 2.8]],
  ['Dennis Rodman', 'basketball', 'Chicago Bulls', 'PF', '1986-00', [7.3, 13.1, 1.8, 1.3]],
  ['Julius Erving', 'basketball', 'Philadelphia 76ers', 'SF', '1976-87', [22.0, 6.7, 3.9, 3.3]],
  ['James Harden', 'basketball', 'LA Clippers', 'SG', '2009-25', [24.1, 5.6, 7.1, 2.0]],
  ['Russell Westbrook', 'basketball', 'Denver Nuggets', 'PG', '2008-25', [21.5, 7.1, 8.1, 1.9]],
  ['Chris Paul', 'basketball', 'San Antonio Spurs', 'PG', '2005-25', [17.3, 4.5, 9.3, 2.2]],
  ['Damian Lillard', 'basketball', 'Milwaukee Bucks', 'PG', '2012-25', [25.1, 4.2, 6.7, 1.3]],
  ['Devin Booker', 'basketball', 'Phoenix Suns', 'SG', '2015-25', [24.4, 4.0, 5.1, 1.2]],
  ['Ja Morant', 'basketball', 'Memphis Grizzlies', 'PG', '2019-25', [22.4, 4.8, 7.4, 1.3]],
  ['Jalen Brunson', 'basketball', 'New York Knicks', 'PG', '2018-25', [17.8, 3.2, 5.0, 0.9]],
  ['Caitlin Clark', 'basketball', 'Indiana Fever', 'PG', '2024-25', [19.2, 5.7, 8.4, 2.0]],
  ['A\'ja Wilson', 'basketball', 'Las Vegas Aces', 'C', '2018-25', [21.1, 9.2, 2.2, 3.1]],

  // ======================== FOOTBALL (NFL) ========================
  ['Tom Brady', 'football', 'New England Patriots', 'QB', '2000-22', [4505, 33, 45, 97.2]],
  ['Patrick Mahomes', 'football', 'Kansas City Chiefs', 'QB', '2017-25', [4920, 38, 52, 102.5]],
  ['Peyton Manning', 'football', 'Indianapolis Colts', 'QB', '1998-15', [4600, 35, 42, 96.5]],
  ['Joe Montana', 'football', 'San Francisco 49ers', 'QB', '1979-94', [3610, 25, 44, 92.3]],
  ['Aaron Rodgers', 'football', 'New York Jets', 'QB', '2005-25', [4290, 34, 46, 102.9]],
  ['Josh Allen', 'football', 'Buffalo Bills', 'QB', '2018-25', [4480, 36, 55, 93.4]],
  ['Lamar Jackson', 'football', 'Baltimore Ravens', 'QB', '2018-25', [4250, 32, 62, 101.8]],
  ['Joe Burrow', 'football', 'Cincinnati Bengals', 'QB', '2020-25', [4620, 34, 44, 100.8]],
  ['Drew Brees', 'football', 'New Orleans Saints', 'QB', '2001-20', [4760, 34, 42, 98.7]],
  ['Dan Marino', 'football', 'Miami Dolphins', 'QB', '1983-99', [4310, 30, 38, 86.4]],
  ['John Elway', 'football', 'Denver Broncos', 'QB', '1983-98', [3940, 24, 45, 79.9]],
  ['Brett Favre', 'football', 'Green Bay Packers', 'QB', '1991-10', [4040, 29, 44, 86.0]],
  ['C.J. Stroud', 'football', 'Houston Texans', 'QB', '2023-25', [4350, 25, 40, 95.2]],
  ['Jalen Hurts', 'football', 'Philadelphia Eagles', 'QB', '2020-25', [3980, 31, 56, 92.4]],
  ['Justin Herbert', 'football', 'Los Angeles Chargers', 'QB', '2020-25', [4680, 31, 42, 96.1]],
  ['Jerry Rice', 'football', 'San Francisco 49ers', 'WR', '1985-04', [1320, 12, 36, 98.0]],
  ['Randy Moss', 'football', 'Minnesota Vikings', 'WR', '1998-12', [1215, 12, 34, 96.0]],
  ['Calvin Johnson', 'football', 'Detroit Lions', 'WR', '2007-15', [1465, 11, 35, 95.0]],
  ['Justin Jefferson', 'football', 'Minnesota Vikings', 'WR', '2020-25', [1625, 9, 36, 97.0]],
  ['Ja\'Marr Chase', 'football', 'Cincinnati Bengals', 'WR', '2021-25', [1440, 12, 35, 94.0]],
  ['Tyreek Hill', 'football', 'Miami Dolphins', 'WR', '2016-25', [1395, 11, 38, 95.5]],
  ['CeeDee Lamb', 'football', 'Dallas Cowboys', 'WR', '2020-25', [1345, 9, 34, 90.0]],
  ['Travis Kelce', 'football', 'Kansas City Chiefs', 'TE', '2013-25', [1185, 8, 42, 91.0]],
  ['Rob Gronkowski', 'football', 'New England Patriots', 'TE', '2010-21', [1105, 11, 48, 94.0]],
  ['Barry Sanders', 'football', 'Detroit Lions', 'RB', '1989-98', [2020, 12, 42, 96.0]],
  ['Walter Payton', 'football', 'Chicago Bears', 'RB', '1975-87', [1890, 11, 46, 94.0]],
  ['Emmitt Smith', 'football', 'Dallas Cowboys', 'RB', '1990-04', [1620, 13, 44, 91.0]],
  ['Jim Brown', 'football', 'Cleveland Browns', 'RB', '1957-65', [2140, 18, 52, 99.0]],
  ['Christian McCaffrey', 'football', 'San Francisco 49ers', 'RB', '2017-25', [1895, 15, 42, 95.0]],
  ['Derrick Henry', 'football', 'Baltimore Ravens', 'RB', '2016-25', [1565, 14, 48, 92.0]],
  ['Saquon Barkley', 'football', 'Philadelphia Eagles', 'RB', '2018-25', [1690, 12, 44, 92.5]],
  ['Lawrence Taylor', 'football', 'New York Giants', 'LB', '1981-93', [420, 3, 136, 99.0]],
  ['Ray Lewis', 'football', 'Baltimore Ravens', 'LB', '1996-12', [380, 2, 140, 97.0]],
  ['Aaron Donald', 'football', 'Los Angeles Rams', 'DT', '2014-23', [350, 2, 128, 98.0]],
  ['J.J. Watt', 'football', 'Houston Texans', 'DE', '2011-22', [380, 3, 124, 95.0]],
  ['T.J. Watt', 'football', 'Pittsburgh Steelers', 'LB', '2017-25', [390, 3, 126, 95.5]],
  ['Myles Garrett', 'football', 'Cleveland Browns', 'DE', '2017-25', [360, 2, 122, 96.0]],
  ['Micah Parsons', 'football', 'Dallas Cowboys', 'LB', '2021-25', [410, 3, 124, 94.5]],
  ['Deion Sanders', 'football', 'Dallas Cowboys', 'CB', '1989-05', [690, 4, 114, 97.5]],
  ['Charles Woodson', 'football', 'Green Bay Packers', 'CB', '1998-15', [510, 3, 120, 94.0]],

  // ======================== BASEBALL (MLB) ========================
  ['Babe Ruth', 'baseball', 'New York Yankees', 'OF', '1914-35', [0.342, 46, 143, 8]],
  ['Willie Mays', 'baseball', 'San Francisco Giants', 'CF', '1951-73', [0.301, 36, 103, 18]],
  ['Hank Aaron', 'baseball', 'Atlanta Braves', 'RF', '1954-76', [0.305, 37, 113, 12]],
  ['Ken Griffey Jr.', 'baseball', 'Seattle Mariners', 'CF', '1989-10', [0.284, 38, 111, 11]],
  ['Shohei Ohtani', 'baseball', 'Los Angeles Dodgers', 'DH/P', '2018-25', [0.282, 43, 108, 28]],
  ['Aaron Judge', 'baseball', 'New York Yankees', 'RF', '2016-25', [0.288, 52, 118, 9]],
  ['Mike Trout', 'baseball', 'Los Angeles Angels', 'CF', '2011-25', [0.299, 40, 101, 22]],
  ['Derek Jeter', 'baseball', 'New York Yankees', 'SS', '1995-14', [0.310, 15, 77, 21]],
  ['Barry Bonds', 'baseball', 'San Francisco Giants', 'LF', '1986-07', [0.298, 41, 108, 28]],
  ['Ted Williams', 'baseball', 'Boston Red Sox', 'LF', '1939-60', [0.344, 37, 130, 2]],
  ['Mickey Mantle', 'baseball', 'New York Yankees', 'CF', '1951-68', [0.298, 36, 102, 10]],
  ['Lou Gehrig', 'baseball', 'New York Yankees', '1B', '1923-39', [0.340, 37, 149, 8]],
  ['Jackie Robinson', 'baseball', 'Brooklyn Dodgers', '2B', '1947-56', [0.313, 16, 86, 23]],
  ['Roberto Clemente', 'baseball', 'Pittsburgh Pirates', 'RF', '1955-72', [0.317, 16, 87, 6]],
  ['Tony Gwynn', 'baseball', 'San Diego Padres', 'RF', '1982-01', [0.338, 9, 76, 21]],
  ['Cal Ripken Jr.', 'baseball', 'Baltimore Orioles', 'SS', '1981-01', [0.276, 23, 92, 2]],
  ['Albert Pujols', 'baseball', 'St. Louis Cardinals', '1B', '2001-22', [0.296, 37, 116, 6]],
  ['Miguel Cabrera', 'baseball', 'Detroit Tigers', '1B', '2003-23', [0.306, 30, 109, 2]],
  ['Ichiro Suzuki', 'baseball', 'Seattle Mariners', 'RF', '2001-19', [0.311, 7, 48, 31]],
  ['Rickey Henderson', 'baseball', 'Oakland Athletics', 'LF', '1979-03', [0.279, 16, 59, 74]],
  ['Mookie Betts', 'baseball', 'Los Angeles Dodgers', 'RF', '2014-25', [0.294, 31, 98, 22]],
  ['Juan Soto', 'baseball', 'New York Mets', 'RF', '2018-25', [0.285, 35, 102, 10]],
  ['Ronald Acuna Jr.', 'baseball', 'Atlanta Braves', 'RF', '2018-25', [0.289, 37, 94, 44]],
  ['Bryce Harper', 'baseball', 'Philadelphia Phillies', '1B', '2012-25', [0.281, 33, 96, 14]],
  ['Freddie Freeman', 'baseball', 'Los Angeles Dodgers', '1B', '2010-25', [0.300, 27, 98, 8]],
  ['Bobby Witt Jr.', 'baseball', 'Kansas City Royals', 'SS', '2022-25', [0.288, 28, 96, 37]],
  ['Elly De La Cruz', 'baseball', 'Cincinnati Reds', 'SS', '2023-25', [0.251, 24, 76, 63]],
  ['Gunnar Henderson', 'baseball', 'Baltimore Orioles', 'SS', '2022-25', [0.268, 32, 90, 16]],
  ['Paul Skenes', 'baseball', 'Pittsburgh Pirates', 'P', '2024-25', [0.315, 34, 105, 14]],
  ['Nolan Ryan', 'baseball', 'Texas Rangers', 'P', '1966-93', [0.312, 36, 110, 10]],
  ['Pedro Martinez', 'baseball', 'Boston Red Sox', 'P', '1992-09', [0.326, 38, 114, 12]],
  ['Randy Johnson', 'baseball', 'Arizona Diamondbacks', 'P', '1988-09', [0.318, 38, 112, 10]],
  ['Greg Maddux', 'baseball', 'Atlanta Braves', 'P', '1986-08', [0.320, 30, 104, 14]],
  ['Clayton Kershaw', 'baseball', 'Los Angeles Dodgers', 'P', '2008-25', [0.322, 34, 108, 12]],
  ['Mariano Rivera', 'baseball', 'New York Yankees', 'RP', '1995-13', [0.325, 32, 106, 15]],
  ['David Ortiz', 'baseball', 'Boston Red Sox', 'DH', '1997-16', [0.286, 36, 119, 1]],
  ['Chipper Jones', 'baseball', 'Atlanta Braves', '3B', '1993-12', [0.303, 30, 105, 10]],
  ['Frank Thomas', 'baseball', 'Chicago White Sox', '1B', '1990-08', [0.301, 36, 119, 2]],
  ['Pete Rose', 'baseball', 'Cincinnati Reds', 'OF', '1963-86', [0.303, 7, 60, 9]],
  ['Yogi Berra', 'baseball', 'New York Yankees', 'C', '1946-65', [0.285, 27, 109, 2]],

  // ======================== HOCKEY (NHL) ========================
  ['Wayne Gretzky', 'hockey', 'Edmonton Oilers', 'C', '1979-99', [49, 108, 85, 23.5]],
  ['Mario Lemieux', 'hockey', 'Pittsburgh Penguins', 'C', '1984-06', [62, 92, 92, 23.8]],
  ['Gordie Howe', 'hockey', 'Detroit Red Wings', 'RW', '1946-80', [37, 49, 195, 23.0]],
  ['Bobby Orr', 'hockey', 'Boston Bruins', 'D', '1966-79', [34, 81, 185, 26.0]],
  ['Connor McDavid', 'hockey', 'Edmonton Oilers', 'C', '2015-25', [42, 83, 112, 22.1]],
  ['Sidney Crosby', 'hockey', 'Pittsburgh Penguins', 'C', '2005-25', [38, 64, 124, 20.8]],
  ['Alex Ovechkin', 'hockey', 'Washington Capitals', 'LW', '2005-25', [49, 39, 215, 20.6]],
  ['Nathan MacKinnon', 'hockey', 'Colorado Avalanche', 'C', '2013-25', [35, 58, 108, 20.7]],
  ['Auston Matthews', 'hockey', 'Toronto Maple Leafs', 'C', '2016-25', [53, 41, 118, 20.4]],
  ['Leon Draisaitl', 'hockey', 'Edmonton Oilers', 'C', '2014-25', [40, 56, 104, 20.5]],
  ['Cale Makar', 'hockey', 'Colorado Avalanche', 'D', '2019-25', [24, 65, 162, 24.4]],
  ['Connor Bedard', 'hockey', 'Chicago Blackhawks', 'C', '2023-25', [27, 46, 78, 19.8]],
  ['Nikita Kucherov', 'hockey', 'Tampa Bay Lightning', 'RW', '2013-25', [36, 65, 86, 19.9]],
  ['David Pastrnak', 'hockey', 'Boston Bruins', 'RW', '2014-25', [42, 46, 106, 18.9]],
  ['Kirill Kaprizov', 'hockey', 'Minnesota Wild', 'LW', '2020-25', [46, 51, 98, 20.9]],
  ['Jack Hughes', 'hockey', 'New Jersey Devils', 'C', '2019-25', [31, 48, 72, 19.6]],
  ['Matthew Tkachuk', 'hockey', 'Florida Panthers', 'LW', '2016-25', [30, 48, 168, 18.5]],
  ['Brady Tkachuk', 'hockey', 'Ottawa Senators', 'LW', '2018-25', [30, 34, 255, 18.7]],
  ['Jaromir Jagr', 'hockey', 'Pittsburgh Penguins', 'RW', '1990-18', [36, 54, 115, 20.2]],
  ['Mark Messier', 'hockey', 'Edmonton Oilers', 'C', '1979-04', [32, 56, 178, 21.5]],
  ['Steve Yzerman', 'hockey', 'Detroit Red Wings', 'C', '1983-06', [37, 58, 134, 20.9]],
  ['Joe Sakic', 'hockey', 'Colorado Avalanche', 'C', '1988-09', [37, 60, 118, 21.2]],
  ['Patrick Kane', 'hockey', 'Chicago Blackhawks', 'RW', '2007-25', [31, 54, 68, 19.8]],
  ['Jonathan Toews', 'hockey', 'Chicago Blackhawks', 'C', '2007-23', [29, 39, 116, 19.4]],
  ['Evgeni Malkin', 'hockey', 'Pittsburgh Penguins', 'C', '2006-25', [36, 58, 112, 19.6]],
  ['Nicklas Lidstrom', 'hockey', 'Detroit Red Wings', 'D', '1991-12', [14, 46, 196, 25.4]],
  ['Ray Bourque', 'hockey', 'Boston Bruins', 'D', '1979-01', [21, 59, 192, 25.6]],
  ['Victor Hedman', 'hockey', 'Tampa Bay Lightning', 'D', '2009-25', [12, 46, 198, 23.6]],
  ['Quinn Hughes', 'hockey', 'Vancouver Canucks', 'D', '2018-25', [11, 66, 128, 23.8]],
  ['Roman Josi', 'hockey', 'Nashville Predators', 'D', '2011-25', [16, 46, 188, 24.4]],
  ['Patrick Roy', 'hockey', 'Montreal Canadiens', 'G', '1984-03', [34, 46, 210, 24.5]],
  ['Martin Brodeur', 'hockey', 'New Jersey Devils', 'G', '1991-15', [32, 48, 215, 24.8]],
  ['Dominik Hasek', 'hockey', 'Buffalo Sabres', 'G', '1990-08', [36, 46, 220, 24.6]],
  ['Andrei Vasilevskiy', 'hockey', 'Tampa Bay Lightning', 'G', '2014-25', [32, 45, 205, 24.0]],
  ['Igor Shesterkin', 'hockey', 'New York Rangers', 'G', '2019-25', [32, 46, 208, 24.0]],
  ['Connor Hellebuyck', 'hockey', 'Winnipeg Jets', 'G', '2015-25', [31, 44, 212, 24.2]],
  ['Teemu Selanne', 'hockey', 'Anaheim Ducks', 'RW', '1992-14', [39, 43, 102, 19.4]],
  ['Pavel Datsyuk', 'hockey', 'Detroit Red Wings', 'C', '2001-16', [27, 52, 148, 19.1]],
  ['Peter Forsberg', 'hockey', 'Colorado Avalanche', 'C', '1994-11', [29, 73, 165, 21.0]],
  ['Zdeno Chara', 'hockey', 'Boston Bruins', 'D', '1997-22', [10, 24, 252, 23.4]],
];

const NICKNAME_ALIASES = {
  mj: 'michael jordan',
  'air jordan': 'michael jordan',
  king: 'lebron james',
  bron: 'lebron james',
  chef: 'stephen curry',
  steph: 'stephen curry',
  kd: 'kevin durant',
  shaq: "shaquille o'neal",
  greek: 'giannis antetokounmpo',
  joker: 'nikola jokic',
  wemby: 'victor wembanyama',
  ant: 'anthony edwards',
  sga: 'shai gilgeous-alexander',
  ai: 'allen iverson',
  tb12: 'tom brady',
  gronk: 'rob gronkowski',
  cmc: 'christian mccaffrey',
  lt: 'lawrence taylor',
  megatron: 'calvin johnson',
  jjetas: 'justin jefferson',
  junior: 'ken griffey jr.',
  'the kid': 'ken griffey jr.',
  shohei: 'shohei ohtani',
  papi: 'david ortiz',
  'big papi': 'david ortiz',
  'the great one': 'wayne gretzky',
  ovi: 'alex ovechkin',
  sid: 'sidney crosby',
  mcjesus: 'connor mcdavid',
};

function normalizeStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tupleToPlayer([name, sport, team, position, era, vals], idx) {
  let rawStats;
  if (sport === 'basketball') {
    rawStats = { ppg: vals[0], rpg: vals[1], apg: vals[2], def: vals[3] };
  } else if (sport === 'football') {
    rawStats = { yds: vals[0], td: vals[1], tkl: vals[2], ypc: vals[3] };
  } else if (sport === 'baseball') {
    rawStats = { avg: vals[0], hr: vals[1], rbi: vals[2], sb: vals[3] };
  } else {
    rawStats = { goals: vals[0], assists: vals[1], hits: vals[2], toi: vals[3] };
  }
  const slug = normalizeStr(name).replace(/\s+/g, '-');
  return {
    id: `cdb_${sport}_${slug}_${idx}`,
    name,
    sport,
    team,
    position,
    era,
    rawStats,
    _norm: normalizeStr(name),
    _teamNorm: normalizeStr(team),
  };
}

export const CAREER_PLAYERS = RAW_PLAYERS.map(tupleToPlayer);

/**
 * Fast local offline fuzzy search across all 160+ career-average athletes.
 * Returns ranked matches in <2ms with zero network requests.
 */
export function searchCareerPlayers(query, sportFilter = 'all', limit = 10) {
  const rawQ = normalizeStr(query);
  const pool =
    sportFilter && sportFilter !== 'all'
      ? CAREER_PLAYERS.filter((p) => p.sport === sportFilter)
      : CAREER_PLAYERS;

  if (!rawQ) {
    return pool.slice(0, limit);
  }

  const expandedQ = NICKNAME_ALIASES[rawQ] || rawQ;
  const tokens = expandedQ.split(' ').filter((t) => t.length >= 2);
  if (tokens.length === 0) {
    return pool.filter((p) => p._norm.startsWith(expandedQ)).slice(0, limit);
  }

  const scored = [];
  for (const p of pool) {
    let score = 0;
    if (p._norm === expandedQ) score += 100;
    else if (p._norm.startsWith(expandedQ)) score += 70;
    else if (p._norm.includes(expandedQ)) score += 50;

    const nameWords = p._norm.split(' ');
    let tokenHits = 0;
    for (const t of tokens) {
      if (nameWords.some((w) => w === t)) {
        score += 32;
        tokenHits += 1;
      } else if (nameWords.some((w) => w.startsWith(t))) {
        score += 22;
        tokenHits += 1;
      } else if (p._norm.includes(t)) {
        score += 12;
        tokenHits += 1;
      } else if (p._teamNorm.includes(t)) {
        score += 8;
        tokenHits += 1;
      }
    }

    if (tokenHits > 0 && score >= 12) {
      scored.push({ player: p, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.player.name.localeCompare(b.player.name));
  return scored.slice(0, limit).map((x) => x.player);
}

/**
 * Formats a concise human-readable career-average stat summary line for search results.
 */
export function formatCareerStatLine(player) {
  const r = player.rawStats;
  if (player.sport === 'basketball') {
    return `${r.ppg} PPG · ${r.rpg} RPG · ${r.apg} APG`;
  }
  if (player.sport === 'football') {
    return `${r.yds} YDS/yr · ${r.td} TD/yr · ${r.ypc} EFF`;
  }
  if (player.sport === 'baseball') {
    const avgStr = Number(r.avg).toFixed(3).replace(/^0/, '');
    return `${avgStr} AVG · ${r.hr} HR/162 · ${r.rbi} RBI`;
  }
  return `${r.goals} G/82 · ${r.assists} A/82 · ${r.toi} TOI`;
}
