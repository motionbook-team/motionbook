"""Generate common comparison profiles from the existing reference pose JSON."""
import argparse
from server.common.profile import save_profile

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--pose", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    save_profile(args.pose, args.output)
