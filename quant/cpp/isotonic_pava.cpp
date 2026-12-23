// Isotonic calibration audit via Pool Adjacent Violators Algorithm (PAVA).
// Reads "pred,label" rows from stdin; emits a deterministic JSON report to stdout.
// Minimises sum_i (f_i - y_i)^2 subject to f_1 <= f_2 <= ... <= f_n.
#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Block {
    double sum_pred;
    double sum_y;
    int count;
    int lo;
    int hi;
    double mean() const { return sum_y / static_cast<double>(count); }
    double pred_mean() const { return sum_pred / static_cast<double>(count); }
};

static double clip(double x, double lo, double hi) {
    return std::max(lo, std::min(hi, x));
}

static double brier(const std::vector<double>& p, const std::vector<int>& y) {
    double s = 0.0;
    for (size_t i = 0; i < p.size(); ++i) {
        double d = p[i] - static_cast<double>(y[i]);
        s += d * d;
    }
    return s / static_cast<double>(p.size());
}

static double log_loss(const std::vector<double>& p, const std::vector<int>& y) {
    double s = 0.0;
    for (size_t i = 0; i < p.size(); ++i) {
        double q = clip(p[i], 1e-7, 1.0 - 1e-7);
        s -= static_cast<double>(y[i]) * std::log(q) + (1.0 - static_cast<double>(y[i])) * std::log(1.0 - q);
    }
    return s / static_cast<double>(p.size());
}

static double ece(const std::vector<double>& p, const std::vector<int>& y, int bins = 12) {
    size_t n = p.size();
    double err = 0.0;
    for (int b = 0; b < bins; ++b) {
        double lo = static_cast<double>(b) / bins;
        double hi = static_cast<double>(b + 1) / bins;
        double sp = 0.0, sy = 0.0;
        int cnt = 0;
        for (size_t i = 0; i < n; ++i) {
            bool in = (p[i] >= lo) && ((b == bins - 1) ? (p[i] <= hi) : (p[i] < hi));
            if (in) {
                sp += p[i];
                sy += static_cast<double>(y[i]);
                ++cnt;
            }
        }
        if (cnt > 0) {
            err += static_cast<double>(cnt) / static_cast<double>(n)
                   * std::abs(sp / static_cast<double>(cnt) - sy / static_cast<double>(cnt));
        }
    }
    return err;
}

int main() {
    std::vector<std::pair<double, int>> obs;
    std::string line;
    while (std::getline(std::cin, line)) {
        if (line.empty()) continue;
        std::replace(line.begin(), line.end(), ',', ' ');
        std::istringstream iss(line);
        double p;
        int y;
        if (iss >> p >> y) obs.emplace_back(p, y);
    }
    if (obs.empty()) {
        std::cerr << "no observations\n";
        return 1;
    }
    std::sort(obs.begin(), obs.end(), [](const auto& a, const auto& b) {
        return a.first < b.first;
    });

    std::vector<Block> blocks;
    long long merges = 0;
    for (int i = 0; i < static_cast<int>(obs.size()); ++i) {
        blocks.push_back({obs[i].first, static_cast<double>(obs[i].second), 1, i, i});
        while (blocks.size() >= 2) {
            size_t k = blocks.size();
            if (blocks[k - 2].mean() <= blocks[k - 1].mean()) break;
            Block a = blocks[k - 2], b = blocks[k - 1];
            blocks[k - 2] = {a.sum_pred + b.sum_pred, a.sum_y + b.sum_y,
                             a.count + b.count, a.lo, b.hi};
            blocks.pop_back();
            ++merges;
        }
    }

    std::vector<double> raw(obs.size()), iso(obs.size());
    std::vector<int> y(obs.size());
    for (int i = 0; i < static_cast<int>(obs.size()); ++i) {
        raw[i] = obs[i].first;
        y[i] = obs[i].second;
    }
    for (const auto& blk : blocks) {
        double v = blk.mean();
        for (int i = blk.lo; i <= blk.hi; ++i) iso[i] = v;
    }

    // 10 deciles of raw prediction, showing the learned monotone calibration map.
    struct Bin { double sp, sy, si; int n; Bin() : sp(0), sy(0), si(0), n(0) {} };
    std::vector<Bin> bins(10);
    for (size_t i = 0; i < raw.size(); ++i) {
        int b = std::min(9, static_cast<int>(raw[i] * 10.0));
        bins[b].sp += raw[i];
        bins[b].si += iso[i];
        bins[b].sy += static_cast<double>(y[i]);
        bins[b].n += 1;
    }

    std::ostringstream out;
    out << std::fixed << std::setprecision(6);
    out << "{\"n_obs\":" << obs.size()
        << ",\"n_pools\":" << blocks.size()
        << ",\"n_merges\":" << merges
        << ",\"brier_raw\":" << brier(raw, y)
        << ",\"brier_iso\":" << brier(iso, y)
        << ",\"logloss_raw\":" << log_loss(raw, y)
        << ",\"logloss_iso\":" << log_loss(iso, y)
        << ",\"ece_raw\":" << ece(raw, y)
        << ",\"ece_iso\":" << ece(iso, y)
        << ",\"bins\":[";
    bool first = true;
    for (int b = 0; b < 10; ++b) {
        if (bins[b].n == 0) continue;
        if (!first) out << ",";
        first = false;
        out << "{\"bin\":\"" << b * 10 << "–" << (b + 1) * 10 << "%\",\"n\":" << bins[b].n
            << ",\"raw\":" << bins[b].sp / bins[b].n
            << ",\"iso\":" << bins[b].si / bins[b].n
            << ",\"realised\":" << bins[b].sy / bins[b].n << "}";
    }
    out << "]}";
    std::cout << out.str() << "\n";
    return 0;
}
